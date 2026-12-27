// Export and import of settings. Pure: no `obsidian` import.
import { defaultSettings, isObject, normalizeSettings } from "./data.ts";
import type { Appearance, BaseChoice, PaletteColor, Settings, ValueEntry } from "./data.ts";

export const FORMAT = "litmus-settings";
export const VERSION = 1;

/** Keys that hold per-row choices, and therefore file and folder names. */
const ROW_KEYS = ["base", "appearance", "folderSignals"] as const;

export function serializeSettings(settings: Settings, includeRows: boolean): string {
  const out: Partial<Settings> = { ...settings };
  if (!includeRows) for (const key of ROW_KEYS) delete out[key];
  return JSON.stringify({ format: FORMAT, version: VERSION, settings: out }, null, 2);
}

/** The untrusted `settings` object of a valid export. */
export type Imported = Record<string, unknown>;

export type ParseResult = { ok: true; data: Imported } | { ok: false; error: string };

export function parseExport(text: string): ParseResult {
  const refuse = (error: string): ParseResult => ({ ok: false, error });
  let file: unknown;
  try {
    file = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    return refuse("This is not valid JSON.");
  }
  if (!isObject(file) || file.format !== FORMAT) return refuse("This is not a Litmus export.");
  const { version, settings } = file;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1 || !isObject(settings)) {
    return refuse("This Litmus export is damaged.");
  }
  if (version > VERSION) return refuse("This export comes from a newer Litmus. Update the plugin first.");
  return { ok: true, data: settings };
}

/** Entries match by value, ignoring case. A match is replaced in place, the rest are added. */
function mergeValues(current: ValueEntry[], incoming: ValueEntry[]): ValueEntry[] {
  const key = (e: ValueEntry) => e.value.trim().toLowerCase();
  const out = current.map((e) => ({ ...e }));
  for (const entry of incoming) {
    const at = out.findIndex((e) => key(e) === key(entry));
    if (at < 0) out.push(entry);
    else out[at] = entry;
  }
  return out;
}

function mergePalette(current: PaletteColor[], incoming: PaletteColor[]): PaletteColor[] {
  const out = current.map((e) => ({ ...e }));
  for (const entry of incoming) {
    const at = out.findIndex((e) => e.id === entry.id);
    if (at < 0) out.push(entry);
    else out[at] = entry;
  }
  return out;
}

export type ImportMode = "merge" | "replace";

/** The settings an import would produce. Neither argument is changed. */
export function applyImport(current: Settings, data: Imported, mode: ImportMode): Settings {
  if (mode === "replace") {
    // An export without per-row choices says nothing about them, so they are kept.
    const start = defaultSettings();
    start.base = current.base;
    start.appearance = current.appearance;
    start.folderSignals = current.folderSignals;
    return normalizeSettings(data, start);
  }
  const next = normalizeSettings(data, current);
  // Object spread defines own properties, so no key is special.
  if (isObject(data.base)) next.base = { ...current.base, ...next.base };
  if (isObject(data.appearance)) next.appearance = { ...current.appearance, ...next.appearance };
  if (isObject(data.folderSignals)) next.folderSignals = { ...current.folderSignals, ...next.folderSignals };
  if (Array.isArray(data.values)) next.values = mergeValues(current.values, next.values);
  if (Array.isArray(data.tags)) next.tags = mergeValues(current.tags, next.tags);
  if (Array.isArray(data.palette)) next.palette = mergePalette(current.palette, next.palette);
  return next;
}

export interface Counts {
  added: number;
  changed: number;
  removed: number;
}

export interface ImportSummary {
  /** The other settings that change. */
  settings: (keyof Settings)[];
  rows: Counts;
  values: Counts;
  /** Imported paths that do not exist in this vault. */
  missing: number;
}

function compare(before: Map<string, string>, after: Map<string, string>): Counts {
  const counts = { added: 0, changed: 0, removed: 0 };
  for (const [key, value] of after) {
    if (!before.has(key)) counts.added++;
    else if (before.get(key) !== value) counts.changed++;
  }
  for (const key of before.keys()) if (!after.has(key)) counts.removed++;
  return counts;
}

/** One line per path, combining both per-row records. */
function rowMap(settings: Settings): Map<string, string> {
  const rows = new Map<string, unknown[]>();
  ROW_KEYS.forEach((key, i) => {
    for (const [path, choice] of Object.entries<BaseChoice | Appearance>(settings[key])) {
      const row = rows.get(path) ?? [null, null, null];
      row[i] = typeof choice === "string" ? choice : [choice.fill, choice.strength];
      rows.set(path, row);
    }
  });
  return new Map([...rows].map(([path, row]) => [path, JSON.stringify(row)]));
}

const valueMap = (values: ValueEntry[]) =>
  new Map(values.map((e) => [e.value.trim().toLowerCase(), JSON.stringify([e.value, e.color, e.badge, e.icon])]));

export function summarizeImport(
  current: Settings,
  data: Imported,
  mode: ImportMode,
  exists: (path: string) => boolean,
): ImportSummary {
  const next = applyImport(current, data, mode);
  const names = (Object.keys(next) as (keyof Settings)[]).filter(
    (key) =>
      key !== "base" &&
      key !== "appearance" &&
      key !== "folderSignals" &&
      JSON.stringify(current[key]) !== JSON.stringify(next[key]),
  );
  const imported = [...rowMap(normalizeSettings(data)).keys()];
  return {
    settings: names,
    rows: compare(rowMap(current), rowMap(next)),
    values: compare(valueMap(current.values), valueMap(next.values)),
    missing: imported.filter((path) => !exists(path)).length,
  };
}
