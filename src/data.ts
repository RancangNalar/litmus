// Settings shape, defaults and validation. Pure: no `obsidian` import.

export const THEME_COLORS = ["red", "orange", "yellow", "green", "cyan", "blue", "purple", "pink"] as const;

/** A theme color name, or a custom "#rrggbb". */
export type Color = string;
/** A stored base choice: a color, or "off". No entry means "inherit". */
export type BaseChoice = Color;
export type BaseChoices = Record<string, BaseChoice>;
export const OFF = "off";

export const SIGNAL_TYPES = ["none", "modified", "created", "date", "value", "tag", "tasks"] as const;
export type SignalType = (typeof SIGNAL_TYPES)[number];

export const FILLS = ["background", "top", "bottom", "text"] as const;
export type Fill = (typeof FILLS)[number];
export const STRENGTHS = ["soft", "bold"] as const;
export type Strength = (typeof STRENGTHS)[number];
/** How a row with only one of the two colors is drawn. */
export const SINGLE_COLORS = ["fade", "solid"] as const;
export type SingleColor = (typeof SINGLE_COLORS)[number];
export const SINGLE_COLOR_NAMES: Record<SingleColor, string> = { fade: "Fade", solid: "Solid" };
/** A row's own override. A missing field means "Default". */
export interface Appearance {
  fill?: Fill;
  strength?: Strength;
}
export type AppearanceOverrides = Record<string, Appearance>;

export const FILL_NAMES: Record<Fill, string> = {
  background: "Background",
  top: "Top stripe",
  bottom: "Bottom stripe",
  text: "Text",
};
export const STRENGTH_NAMES: Record<Strength, string> = { soft: "Soft", bold: "Bold" };

export function isFill(value: unknown): value is Fill {
  return (FILLS as readonly unknown[]).includes(value);
}

export function isStrength(value: unknown): value is Strength {
  return (STRENGTHS as readonly unknown[]).includes(value);
}

export function isSingleColor(value: unknown): value is SingleColor {
  return (SINGLE_COLORS as readonly unknown[]).includes(value);
}

export interface ValueEntry {
  value: string;
  color: Color;
  badge: string;
  /** An Obsidian icon id, or "". */
  icon: string;
}

export interface PaletteColor {
  id: string;
  name: string;
  /** A theme color name or "#rrggbb". */
  color: Color;
}

export const PALETTE_PREFIX = "palette:";

export function isPaletteRef(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(PALETTE_PREFIX) && value.length > PALETTE_PREFIX.length;
}

export function isStoredColor(value: unknown): value is Color {
  return isColor(value) || isPaletteRef(value);
}

/** Resolves a theme color, hex color, or `palette:<id>` reference to a drawable Color, or null if missing. */
export function resolveColorToken(token: Color | null | undefined, palette: readonly PaletteColor[] = []): Color | null {
  if (!token) return null;
  if (isPaletteRef(token)) {
    const id = token.slice(PALETTE_PREFIX.length);
    const entry = palette.find((p) => p.id === id);
    return entry && isColor(entry.color) ? entry.color : null;
  }
  return isColor(token) ? token : null;
}

export function formatColorToken(token: Color, palette: readonly PaletteColor[] = []): string {
  if (isPaletteRef(token)) {
    const id = token.slice(PALETTE_PREFIX.length);
    const entry = palette.find((p) => p.id === id);
    return entry ? `${entry.name || id} (${entry.color})` : `deleted swatch (${id})`;
  }
  return token;
}

export type RuleTarget = "both" | "folder" | "file";

export interface BaseRule {
  pattern: string;
  color: Color;
  target: RuleTarget;
}

export interface Settings {
  base: BaseChoices;
  palette: PaletteColor[];
  baseRules: BaseRule[];
  signal: SignalType;
  fallbackSignal: SignalType;
  folderSignals: Record<string, SignalType>;
  folderRollup: boolean;
  freshColor: Color;
  staleColor: Color;
  overdueColor: Color;
  soonColor: Color;
  openTasksColor: Color;
  doneTasksColor: Color;
  taskCountBadge: boolean;
  ageDays: number;
  soonDays: number;
  dateProperty: string;
  valueProperty: string;
  values: ValueEntry[];
  tags: ValueEntry[];
  tagMatchNested: boolean;
  appearance: AppearanceOverrides;
  fill: Fill;
  strength: Strength;
  folderFill: Fill | "same";
  folderStrength: Strength | "same";
  autoIcons: boolean;
  colorBookmarks: boolean;
  indentBand: boolean;
  indentRails: boolean;
  depthFade: boolean;
  depthFadeStep: number;
  colorTabs: boolean;
  colorQuickSwitcher: boolean;
  colorSearch: boolean;
  singleColor: SingleColor;
  /** Strength of the soft background tint, in percent. */
  tint: number;
}

export const TINT_MIN = 5;
export const TINT_MAX = 60;

/** A fresh copy on every call, so nothing mutable is ever shared. */
export function defaultSettings(): Settings {
  return {
    base: {},
    palette: [],
    baseRules: [],
    signal: "modified",
    fallbackSignal: "none",
    folderSignals: {},
    folderRollup: true,
    freshColor: "green",
    staleColor: "#888888",
    overdueColor: "red",
    soonColor: "orange",
    openTasksColor: "orange",
    doneTasksColor: "green",
    taskCountBadge: true,
    ageDays: 30,
    soonDays: 7,
    dateProperty: "due",
    valueProperty: "status",
    values: [
      { value: "blocked", color: "red", badge: "!", icon: "" },
      { value: "in-progress", color: "yellow", badge: "", icon: "" },
      { value: "done", color: "green", badge: "", icon: "" },
    ],
    tags: [
      { value: "blocked", color: "red", badge: "!", icon: "" },
      { value: "review", color: "purple", badge: "", icon: "" },
      { value: "done", color: "green", badge: "", icon: "" },
    ],
    tagMatchNested: true,
    appearance: {},
    fill: "background",
    strength: "soft",
    folderFill: "same",
    folderStrength: "same",
    autoIcons: false,
    colorBookmarks: true,
    indentBand: true,
    indentRails: true,
    depthFade: false,
    depthFadeStep: 12,
    colorTabs: true,
    colorQuickSwitcher: true,
    colorSearch: true,
    singleColor: "fade",
    tint: 25,
  };
}

export function isColor(value: unknown): value is Color {
  return (
    typeof value === "string" &&
    ((THEME_COLORS as readonly string[]).includes(value) || /^#[0-9a-f]{6}$/i.test(value))
  );
}

export function trimBadge(badge: string): string {
  return Array.from(badge.trim()).slice(0, 3).join("");
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeAppearance(data: Record<string, unknown>): AppearanceOverrides {
  const entries: [string, Appearance][] = [];
  for (const [path, raw] of Object.entries(data)) {
    if (!isObject(raw)) continue;
    const own: Appearance = {};
    if (isFill(raw.fill)) own.fill = raw.fill;
    if (isStrength(raw.strength)) own.strength = raw.strength;
    if (own.fill || own.strength) entries.push([path, own]);
  }
  // fromEntries creates plain own properties, even for a key such as "__proto__".
  return Object.fromEntries(entries);
}

/** Turns untrusted data into valid settings, falling back field by field. */
export function normalizeSettings(data: unknown, fallback: Settings = defaultSettings()): Settings {
  const out: Settings = JSON.parse(JSON.stringify(fallback)) as Settings;
  if (!isObject(data)) return out;

  if (isObject(data.base)) {
    out.base = Object.fromEntries(
      Object.entries(data.base).filter((e): e is [string, string] => e[1] === OFF || isStoredColor(e[1])),
    );
  }
  if (Array.isArray(data.palette)) {
    const seen = new Set<string>();
    const list: PaletteColor[] = [];
    for (const item of data.palette) {
      if (!isObject(item) || typeof item.id !== "string" || !item.id.trim() || seen.has(item.id.trim())) continue;
      const id = item.id.trim();
      seen.add(id);
      list.push({
        id,
        name: typeof item.name === "string" ? item.name.trim() : "",
        color: isColor(item.color) ? item.color : "blue",
      });
    }
    out.palette = list;
  }
  if (Array.isArray(data.baseRules)) {
    out.baseRules = data.baseRules
      .filter(isObject)
      .filter((r) => typeof r.pattern === "string" && isStoredColor(r.color))
      .map((r) => ({
        pattern: (r.pattern as string).trim(),
        color: r.color as Color,
        target: r.target === "folder" || r.target === "file" ? r.target : "both",
      }));
  }
  if (isObject(data.appearance)) out.appearance = normalizeAppearance(data.appearance);
  if (isFill(data.fill)) out.fill = data.fill;
  if (isStrength(data.strength)) out.strength = data.strength;
  if (data.folderFill === "same" || isFill(data.folderFill)) out.folderFill = data.folderFill;
  if (data.folderStrength === "same" || isStrength(data.folderStrength)) out.folderStrength = data.folderStrength;
  if (typeof data.autoIcons === "boolean") out.autoIcons = data.autoIcons;
  if (typeof data.colorBookmarks === "boolean") out.colorBookmarks = data.colorBookmarks;
  if (typeof data.indentBand === "boolean") out.indentBand = data.indentBand;
  if (typeof data.indentRails === "boolean") out.indentRails = data.indentRails;
  if (typeof data.depthFade === "boolean") out.depthFade = data.depthFade;
  if (typeof data.colorTabs === "boolean") out.colorTabs = data.colorTabs;
  if (typeof data.colorQuickSwitcher === "boolean") out.colorQuickSwitcher = data.colorQuickSwitcher;
  if (typeof data.colorSearch === "boolean") out.colorSearch = data.colorSearch;
  if (isSingleColor(data.singleColor)) out.singleColor = data.singleColor;
  if ((SIGNAL_TYPES as readonly unknown[]).includes(data.signal)) out.signal = data.signal as SignalType;
  if ((SIGNAL_TYPES as readonly unknown[]).includes(data.fallbackSignal)) {
    out.fallbackSignal = data.fallbackSignal as SignalType;
  }
  if (isObject(data.folderSignals)) {
    out.folderSignals = Object.fromEntries(
      Object.entries(data.folderSignals).filter(
        (e): e is [string, SignalType] => (SIGNAL_TYPES as readonly unknown[]).includes(e[1]),
      ),
    );
  }
  for (const key of ["freshColor", "staleColor", "overdueColor", "soonColor", "openTasksColor", "doneTasksColor"] as const) {
    const v = data[key];
    if (isColor(v)) out[key] = v;
  }
  if (typeof data.taskCountBadge === "boolean") out.taskCountBadge = data.taskCountBadge;
  for (const key of ["dateProperty", "valueProperty"] as const) {
    const v = data[key];
    if (typeof v === "string") out[key] = v;
  }
  const num = (v: unknown, min: number, max: number, fallback: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;
  out.ageDays = num(data.ageDays, 1, 36500, out.ageDays);
  out.soonDays = num(data.soonDays, 0, 36500, out.soonDays);
  out.tint = num(data.tint, TINT_MIN, TINT_MAX, out.tint);
  out.depthFadeStep = num(data.depthFadeStep, 5, 30, out.depthFadeStep);

  if (typeof data.tagMatchNested === "boolean") out.tagMatchNested = data.tagMatchNested;
  if (typeof data.folderRollup === "boolean") out.folderRollup = data.folderRollup;
  if (Array.isArray(data.values)) {
    out.values = data.values.filter(isObject).map((e) => ({
      value: typeof e.value === "string" ? e.value : "",
      color: isColor(e.color) ? e.color : "blue",
      badge: typeof e.badge === "string" ? trimBadge(e.badge) : "",
      icon: typeof e.icon === "string" ? e.icon.trim() : "",
    }));
  }
  if (Array.isArray(data.tags)) {
    out.tags = data.tags.filter(isObject).map((e) => ({
      value: typeof e.value === "string" ? e.value : "",
      color: isColor(e.color) ? e.color : "blue",
      badge: typeof e.badge === "string" ? trimBadge(e.badge) : "",
      icon: typeof e.icon === "string" ? e.icon.trim() : "",
    }));
  }
  return out;
}
