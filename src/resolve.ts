// The one resolver behind both row drawing and "Why this color?". Pure: no `obsidian` import.
import { OFF, SIGNAL_TYPES, TINT_MIN, isFill, isStoredColor, isStrength, resolveColorToken, trimBadge } from "./data.ts";
import type { BaseChoices, BaseRule, Color, Fill, PaletteColor, Settings, SignalType, Strength } from "./data.ts";
import { pickIcon } from "./icons.ts";
import { matchBaseRule } from "./rules.ts";

export interface TaskCounts {
  open: number;
  done: number;
}

/** Counts unchecked (`" "`) and completed/other tasks from Obsidian's metadata cache listItems. */
export function countTasks(listItems?: readonly { task?: string }[]): TaskCounts {
  let open = 0;
  let done = 0;
  if (!listItems) return { open, done };
  for (const item of listItems) {
    if (typeof item.task !== "string" || item.task.length === 0) continue;
    if (item.task === " ") open++;
    else done++;
  }
  return { open, done };
}

export interface FileFacts {
  /** Epoch milliseconds. */
  ctime: number;
  mtime: number;
  frontmatter?: Record<string, unknown>;
  /** Normalized or raw tags from frontmatter and inline body. */
  tags?: string[];
  tasks?: TaskCounts;
}

export interface Row {
  path: string;
  /** Absent for folders: signals apply to files only. */
  file?: FileFacts;
}

export type BaseResult =
  | { color: Color; rawColor?: Color; source: "own" }
  | { color: Color; rawColor?: Color; source: "inherited"; from: string }
  | { color: Color; rawColor?: Color; source: "rule"; from: string; pattern: string }
  | { color: Color; rawColor?: Color; source: "inherited-rule"; from: string; pattern: string }
  | { color: null; source: "off"; from: string }
  | { color: null; source: "none" };

/** A color, or a blend of two: `mix` is the share of `to`, from 0 to 1. */
export type Paint = { color: Color } | { color: Color; to: Color; mix: number };

export type SignalReason =
  | { type: "none" }
  | { type: "folder" }
  | { type: "modified" | "created"; days: number; mix: number }
  | { type: "date"; property: string; state: "missing" | "invalid" }
  | { type: "date"; property: string; state: "overdue" | "soon" | "later"; date: string; daysUntil: number }
  | { type: "value"; property: string; state: "missing" | "nomatch" }
  | { type: "value"; property: string; state: "match"; value: string }
  | { type: "tag"; state: "missing" | "nomatch" }
  | { type: "tag"; state: "match"; tag: string }
  | { type: "tasks"; open: number; done: number }
  | { type: "rollup"; count: number; fromPath: string };

export interface SignalResult {
  paint: Paint | null;
  badge: string;
  /** The matching value entry's icon, or "". */
  icon: string;
  reason: SignalReason;
  signalSource?: Sourced<SignalType>;
  usedFallback?: boolean;
}

export type Sourced<T> =
  | { value: T; source: "own" | "default" | "folder-default" }
  | { value: T; source: "inherited"; from: string };

const DAY = 86_400_000;

function own<T>(record: Record<string, T>, key: string): T | undefined {
  return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined;
}

/** Own choice beats auto-base rule beats ancestor choice/rule. An ancestor set to Off ends the search. */
export function resolveBase(
  path: string,
  choices: BaseChoices,
  palette: readonly PaletteColor[] = [],
  rules: readonly BaseRule[] = [],
  isFolder = false,
): BaseResult {
  let at = path;
  for (;;) {
    const choice = own(choices, at);
    if (choice === OFF) return { color: null, source: "off", from: at };
    if (isStoredColor(choice)) {
      const color = resolveColorToken(choice, palette);
      if (color) {
        const extra = choice !== color ? { rawColor: choice } : {};
        return at === path
          ? { color, ...extra, source: "own" }
          : { color, ...extra, source: "inherited", from: at };
      }
      return { color: null, source: "none" };
    }
    if (rules.length > 0) {
      const hit = matchBaseRule(at, at === path ? isFolder : true, rules, palette);
      if (hit) {
        const extra = hit.rawColor !== hit.color ? { rawColor: hit.rawColor } : {};
        return at === path
          ? { color: hit.color, ...extra, source: "rule", from: at, pattern: hit.pattern }
          : { color: hit.color, ...extra, source: "inherited-rule", from: at, pattern: hit.pattern };
      }
    }
    const slash = at.lastIndexOf("/");
    if (slash <= 0) return { color: null, source: "none" };
    at = at.slice(0, slash);
  }
}

/** The nearest row (itself first) with a valid value wins, else the fallback. */
function nearest<T>(
  path: string,
  pick: (at: string) => unknown,
  valid: (v: unknown) => v is T,
  fallback: T,
  defaultSource: "default" | "folder-default" = "default",
): Sourced<T> {
  let at = path;
  for (;;) {
    const value = pick(at);
    if (valid(value)) {
      return at === path ? { value, source: "own" } : { value, source: "inherited", from: at };
    }
    const slash = at.lastIndexOf("/");
    if (slash <= 0) return { value: fallback, source: defaultSource };
    at = at.slice(0, slash);
  }
}

/** Fill and strength resolve separately. A base set to Off does not affect them. */
export function resolveAppearance(path: string, settings: Settings, isFolder = false) {
  const { appearance } = settings;
  const useFolderFill = isFolder && settings.folderFill !== "same";
  const useFolderStrength = isFolder && settings.folderStrength !== "same";
  return {
    fill: nearest<Fill>(
      path,
      (at) => own(appearance, at)?.fill,
      isFill,
      useFolderFill ? settings.folderFill as Fill : settings.fill,
      useFolderFill ? "folder-default" : "default",
    ),
    strength: nearest<Strength>(
      path,
      (at) => own(appearance, at)?.strength,
      isStrength,
      useFolderStrength ? settings.folderStrength as Strength : settings.strength,
      useFolderStrength ? "folder-default" : "default",
    ),
  };
}

/** Property names are matched exactly first, then ignoring case (as Obsidian does). */
function property(frontmatter: Record<string, unknown> | undefined, name: string): unknown {
  const wanted = name.trim();
  if (!frontmatter || !wanted) return undefined;
  const exact = own(frontmatter, wanted);
  if (exact !== undefined) return exact;
  const key = Object.keys(frontmatter).find((k) => k.toLowerCase() === wanted.toLowerCase());
  return key === undefined ? undefined : frontmatter[key];
}

/**
 * Reads "YYYY-MM-DD", optionally followed by a time, as a local calendar date.
 * Only a time with an explicit zone (Z or offset) is converted to local time.
 */
export function parseDate(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.exec(text);
  if (!m) return null;
  const [y, month, day] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  const date = new Date(2000, 0, 1);
  date.setFullYear(y, month, day);
  // Rejects dates that roll over, such as 30 February.
  if (date.getMonth() !== month || date.getDate() !== day) return null;
  if (!m[7]) return date;
  const instant = new Date(text.replace(" ", "T"));
  return Number.isNaN(instant.getTime()) ? null : instant;
}

/** Whole calendar days from `from` to `to`, unaffected by daylight saving. */
function calendarDays(from: Date, to: Date): number {
  const utc = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((utc(to) - utc(from)) / DAY);
}

function isoDay(d: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

const clean = (item: unknown): string =>
  typeof item === "string" || typeof item === "number" || typeof item === "boolean"
    ? String(item).trim().toLowerCase()
    : "";

const cleanTag = (item: unknown): string => {
  if (typeof item !== "string") return "";
  return item.trim().replace(/^#+/, "").toLowerCase();
};

/** Collects deduplicated lowercase tags (without leading `#`) from frontmatter and inline tags. */
export function collectTags(frontmatter?: Record<string, unknown>, inlineTags?: readonly string[]): string[] {
  const out = new Set<string>();
  const addRaw = (raw: unknown) => {
    if (Array.isArray(raw)) {
      for (const item of raw) addRaw(item);
      return;
    }
    if (typeof raw !== "string") return;
    for (const part of raw.split(/[,\s]+/)) {
      const normalized = cleanTag(part);
      if (normalized) out.add(normalized);
    }
  };
  if (frontmatter) {
    addRaw(property(frontmatter, "tags"));
    addRaw(property(frontmatter, "tag"));
  }
  if (inlineTags) {
    for (const tag of inlineTags) {
      const normalized = cleanTag(tag);
      if (normalized) out.add(normalized);
    }
  }
  return [...out];
}

/** Resolves which signal type applies to a path: nearest folder override wins over vault default. */
export function resolveSignalSource(path: string, settings: Settings): Sourced<SignalType> {
  return nearest<SignalType>(
    path,
    (at) => own(settings.folderSignals, at),
    (v): v is SignalType => (SIGNAL_TYPES as readonly unknown[]).includes(v),
    settings.signal,
  );
}

function evaluateSingleSignal(signal: SignalType, row: Row, settings: Settings, now: number): SignalResult {
  const nothing = (reason: SignalReason): SignalResult => ({ paint: null, badge: "", icon: "", reason });
  if (signal === "none") return nothing({ type: "none" });
  if (!row.file) return nothing({ type: "folder" });

  if (signal === "modified" || signal === "created") {
    const time = signal === "modified" ? row.file.mtime : row.file.ctime;
    const days = Math.max(0, (now - time) / DAY);
    const mix = Math.min(1, days / settings.ageDays);
    return {
      paint: { color: settings.freshColor, to: settings.staleColor, mix },
      badge: "",
      icon: "",
      reason: { type: signal, days, mix },
    };
  }

  if (signal === "date") {
    const name = settings.dateProperty;
    const raw = property(row.file.frontmatter, name);
    if (raw === undefined || raw === null || raw === "") {
      return nothing({ type: "date", property: name, state: "missing" });
    }
    const date = parseDate(raw);
    if (!date) return nothing({ type: "date", property: name, state: "invalid" });
    const daysUntil = calendarDays(new Date(now), date);
    const state = daysUntil < 0 ? "overdue" : daysUntil <= settings.soonDays ? "soon" : "later";
    const reason: SignalReason = { type: "date", property: name, state, date: isoDay(date), daysUntil };
    if (state === "later") return nothing(reason);
    const color = state === "overdue" ? settings.overdueColor : settings.soonColor;
    return { paint: { color }, badge: "", icon: "", reason };
  }

  if (signal === "tag") {
    const noteTags = collectTags(row.file.frontmatter, row.file.tags);
    if (noteTags.length === 0) return nothing({ type: "tag", state: "missing" });
    const entry = settings.tags.find((e) => {
      const target = cleanTag(e.value);
      if (!target) return false;
      return noteTags.some((t) => t === target || (settings.tagMatchNested && t.startsWith(target + "/")));
    });
    if (!entry) return nothing({ type: "tag", state: "nomatch" });
    return {
      paint: { color: entry.color },
      badge: trimBadge(entry.badge),
      icon: entry.icon,
      reason: { type: "tag", state: "match", tag: cleanTag(entry.value) },
    };
  }

  if (signal === "tasks") {
    const counts = row.file.tasks ?? { open: 0, done: 0 };
    if (counts.open > 0) {
      return {
        paint: { color: settings.openTasksColor },
        badge: settings.taskCountBadge ? (counts.open > 99 ? "99+" : String(counts.open)) : "",
        icon: "",
        reason: { type: "tasks", open: counts.open, done: counts.done },
      };
    }
    if (counts.done > 0) {
      return {
        paint: { color: settings.doneTasksColor },
        badge: "",
        icon: "",
        reason: { type: "tasks", open: 0, done: counts.done },
      };
    }
    return nothing({ type: "tasks", open: 0, done: 0 });
  }

  const name = settings.valueProperty;
  const raw = property(row.file.frontmatter, name);
  const items = (Array.isArray(raw) ? raw : [raw]).map(clean).filter((s) => s !== "");
  if (items.length === 0) return nothing({ type: "value", property: name, state: "missing" });
  // The order of the value list decides, not the order of the note's list.
  const entry = settings.values.find((e) => items.includes(clean(e.value)));
  if (!entry) return nothing({ type: "value", property: name, state: "nomatch" });
  return {
    paint: { color: entry.color },
    badge: trimBadge(entry.badge),
    icon: entry.icon,
    reason: { type: "value", property: name, state: "match", value: entry.value.trim() },
  };
}

export function resolveSignal(row: Row, settings: Settings, now: number): SignalResult {
  const source = resolveSignalSource(row.path, settings);
  const primary = evaluateSingleSignal(source.value, row, settings, now);
  if (primary.paint !== null || primary.badge !== "" || primary.icon !== "") {
    return source.source === "default" ? primary : { ...primary, signalSource: source };
  }
  if (row.file && settings.fallbackSignal !== "none" && settings.fallbackSignal !== source.value) {
    const fallback = evaluateSingleSignal(settings.fallbackSignal, row, settings, now);
    if (fallback.paint !== null || fallback.badge !== "" || fallback.icon !== "") {
      return { ...fallback, signalSource: source, usedFallback: true };
    }
  }
  return source.source === "default" ? primary : { ...primary, signalSource: source };
}

export interface RollupLike {
  paint: Paint;
  badge: string;
  count: number;
  fromPath: string;
  reason: SignalReason;
}

export function resolveRow(row: Row, settings: Settings, now: number, rollup?: RollupLike | null) {
  const signal =
    !row.file && rollup
      ? {
          paint: rollup.paint,
          badge: rollup.badge,
          icon: "",
          reason: { type: "rollup" as const, count: rollup.count, fromPath: rollup.fromPath },
        }
      : resolveSignal(row, settings, now);
  return {
    base: resolveBase(row.path, settings.base, settings.palette, settings.baseRules, !row.file),
    signal,
    appearance: resolveAppearance(row.path, settings, !row.file),
  };
}

/** A CSS color built only from validated colors (or resolved named palette refs), or null. */
export function cssColor(paint: Paint | null, palette: readonly PaletteColor[] = []): string | null {
  if (!paint) return null;
  const from = resolveColorToken(paint.color, palette);
  if (!from) return null;
  const css = (c: Color) => (c.startsWith("#") ? c : `var(--color-${c})`);
  if (!("to" in paint)) return css(from);
  const to = resolveColorToken(paint.to, palette);
  if (!to) return css(from);
  const share = Math.round(Math.min(1, Math.max(0, paint.mix)) * 100);
  if (share === 0) return css(from);
  if (share === 100) return css(to);
  return `color-mix(in srgb, ${css(from)} ${100 - share}%, ${css(to)})`;
}

export interface RowStyle {
  left: string | null;
  right: string | null;
  badge: string;
  tint: number;
  fill: Fill;
  strength: Strength;
  icon: string | null;
  /** Icons follow the base color only, never the signal. */
  iconColor: string | null;
  /** Folder subtree indent rail color (follows base color only). */
  railColor: string | null;
}

/** Nesting depth of a vault path (0 for top-level items). */
export function pathDepth(path: string): number {
  let depth = 0;
  for (let i = 0; i < path.length; i++) {
    if (path.charCodeAt(i) === 47) depth++;
  }
  return depth;
}

/** Reduces tint strength with nesting depth when depth fade is enabled. */
export function effectiveTint(tint: number, depth: number, fade: boolean, step: number): number {
  if (!fade || depth <= 0) return tint;
  return Math.max(TINT_MIN, Math.round(tint * Math.pow(1 - step / 100, depth)));
}

/** Explains a row where only one end has a color of its own, else null. */
export function describeSingle(base: BaseResult, signal: SignalResult, fill: Fill, settings: Settings): string | null {
  const hasBase = base.color !== null;
  if (hasBase === (cssColor(signal.paint) !== null)) return null;
  const which = hasBase ? "base color" : "signal color";
  if (settings.singleColor === "solid") return `Solid: the ${which} fills the whole row, with no gradient.`;
  if (fill === "text") return `Fade: the ${which} blends into the theme's text color.`;
  return `Fade: the ${which} fades out toward the ${hasBase ? "right" : "left"}.`;
}

/** What to draw, or null to leave the row untouched. */
export function rowStyle(
  row: Row,
  settings: Settings,
  now: number,
  knownIcon: (id: string) => boolean = () => true,
  rollup?: RollupLike | null,
): RowStyle | null {
  const { base, signal, appearance } = resolveRow(row, settings, now, rollup);
  const own = cssColor(base.color ? { color: base.color } : null, settings.palette);
  let left = own;
  let right = cssColor(signal.paint, settings.palette);
  // Solid: the one color fills both ends, so drawing needs no special case.
  if (settings.singleColor === "solid") {
    left ??= right;
    right ??= left;
  }
  const icon = settings.autoIcons ? pickIcon(row.path, !row.file, signal.icon, knownIcon) : null;
  if (!left && !right && !icon) return null;
  return {
    left,
    right,
    badge: signal.badge,
    tint: effectiveTint(settings.tint, pathDepth(row.path), settings.depthFade, settings.depthFadeStep),
    fill: appearance.fill.value,
    strength: appearance.strength.value,
    icon,
    iconColor: icon ? own : null,
    railColor: !row.file ? own : null,
  };
}
