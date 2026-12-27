// Import from the File Color plugin's data.json. Pure: no `obsidian` import.
import { isObject } from "./data.ts";
import type { BaseChoices, Color, Settings } from "./data.ts";
import { FORMAT } from "./transfer.ts";
import type { Counts, ImportMode } from "./transfer.ts";

export interface FileColorEntry {
  path: string;
  color: Color;
  paletteName: string;
}

export interface FileColorData {
  base: BaseChoices;
  entries: FileColorEntry[];
  paletteCount: number;
  skipped: number;
  colorBackground: boolean | null;
}

export type FileColorParseResult = { ok: true; data: FileColorData } | { ok: false; error: string };

export interface FileColorSummary {
  rows: Counts;
  missing: string[];
  skipped: number;
  paletteCount: number;
  importedCount: number;
}

/** Accepts `#rrggbb` or `#rgb` hex strings and normalizes them to lowercase `#rrggbb`. */
export function normalizeHex(raw: unknown): Color | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  if (/^#[0-9a-f]{6}$/i.test(text)) return text.toLowerCase();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(text);
  if (!short) return null;
  return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toLowerCase();
}

function cleanPath(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const path = raw.trim().replace(/^\/+|\/+$/g, "");
  return path.length > 0 ? path : null;
}

/** Parses `ecustic/obsidian-file-color`'s saved `data.json`. */
export function parseFileColor(text: string): FileColorParseResult {
  const refuse = (error: string): FileColorParseResult => ({ ok: false, error });
  let file: unknown;
  try {
    file = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    return refuse("This is not valid JSON.");
  }
  if (isObject(file) && file.format === FORMAT) {
    return refuse("This is a Litmus export. Use Import settings instead.");
  }
  if (!isObject(file) || !Array.isArray(file.palette) || !Array.isArray(file.fileColors)) {
    return refuse("This is not a File Color data.json file.");
  }

  const palette = new Map<string, { name: string; color: Color }>();
  for (const item of file.palette) {
    if (!isObject(item) || typeof item.id !== "string" || item.id.trim() === "") continue;
    const color = normalizeHex(item.value);
    if (!color) continue;
    const name = typeof item.name === "string" && item.name.trim() ? item.name.trim() : color;
    palette.set(item.id, { name, color });
  }

  const basePairs: [string, Color][] = [];
  const entriesByPath = new Map<string, FileColorEntry>();
  let skipped = 0;

  for (const item of file.fileColors) {
    if (!isObject(item)) {
      skipped++;
      continue;
    }
    const path = cleanPath(item.path);
    const colorId = typeof item.color === "string" ? item.color : null;
    const swatch = colorId !== null ? palette.get(colorId) : undefined;
    if (!path || !swatch) {
      skipped++;
      continue;
    }
    entriesByPath.set(path, { path, color: swatch.color, paletteName: swatch.name });
  }

  const entries = [...entriesByPath.values()];
  for (const entry of entries) basePairs.push([entry.path, entry.color]);

  return {
    ok: true,
    data: {
      // Object.fromEntries defines plain own properties even for keys like "__proto__".
      base: Object.fromEntries(basePairs),
      entries,
      paletteCount: palette.size,
      skipped,
      colorBackground: typeof file.colorBackground === "boolean" ? file.colorBackground : null,
    },
  };
}

/** Applies imported File Color base choices to a copy of current settings. */
export function applyFileColorImport(current: Settings, data: FileColorData, mode: ImportMode): Settings {
  const next = JSON.parse(JSON.stringify(current)) as Settings;
  next.base = mode === "replace" ? { ...data.base } : { ...current.base, ...data.base };
  return next;
}

function own(record: BaseChoices, key: string): Color | undefined {
  return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined;
}

export function summarizeFileColorImport(
  current: Settings,
  data: FileColorData,
  mode: ImportMode,
  exists: (path: string) => boolean,
): FileColorSummary {
  const next = applyFileColorImport(current, data, mode);
  const counts: Counts = { added: 0, changed: 0, removed: 0 };
  for (const key of Object.keys(next.base)) {
    const prev = own(current.base, key);
    if (prev === undefined) counts.added++;
    else if (prev !== next.base[key]) counts.changed++;
  }
  for (const key of Object.keys(current.base)) {
    if (own(next.base, key) === undefined) counts.removed++;
  }
  const missing = Object.keys(data.base).filter((path) => !exists(path));
  return {
    rows: counts,
    missing,
    skipped: data.skipped,
    paletteCount: data.paletteCount,
    importedCount: data.entries.length,
  };
}
