// Finds, removes, and relinks stored choices whose paths no longer exist. Pure: no `obsidian` import.
import type { Appearance, BaseChoice, Settings, SignalType } from "./data.ts";

export interface OrphanEntry {
  path: string;
  hasBase: boolean;
  base?: BaseChoice;
  hasAppearance: boolean;
  appearance?: Appearance;
  hasFolderSignal: boolean;
  folderSignal?: SignalType;
}

function own<T>(record: Record<string, T>, key: string): T | undefined {
  return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined;
}

export function findOrphans(settings: Settings, exists: (path: string) => boolean): OrphanEntry[] {
  const paths = new Set<string>([
    ...Object.keys(settings.base),
    ...Object.keys(settings.appearance),
    ...Object.keys(settings.folderSignals),
  ]);
  const out: OrphanEntry[] = [];
  for (const path of paths) {
    if (exists(path)) continue;
    const base = own(settings.base, path);
    const appearance = own(settings.appearance, path);
    const folderSignal = own(settings.folderSignals, path);
    out.push({
      path,
      hasBase: base !== undefined,
      base,
      hasAppearance: appearance !== undefined,
      appearance,
      hasFolderSignal: folderSignal !== undefined,
      folderSignal,
    });
  }
  out.sort((a, b) => a.path.localeCompare(b.path));
  return out;
}

export function pruneOrphans(settings: Settings, paths: readonly string[]): Settings {
  const drop = new Set(paths);
  const next = JSON.parse(JSON.stringify(settings)) as Settings;
  next.base = Object.fromEntries(Object.entries(settings.base).filter(([p]) => !drop.has(p)));
  next.appearance = Object.fromEntries(Object.entries(settings.appearance).filter(([p]) => !drop.has(p)));
  next.folderSignals = Object.fromEntries(Object.entries(settings.folderSignals).filter(([p]) => !drop.has(p)));
  return next;
}

export function relinkOrphan(settings: Settings, oldPath: string, newPath: string): Settings {
  const next = JSON.parse(JSON.stringify(settings)) as Settings;
  const move = <T>(record: Record<string, T>): Record<string, T> => {
    const entries = Object.entries(record).filter(([p]) => p !== oldPath && p !== newPath);
    const value = own(record, oldPath);
    if (value !== undefined) entries.push([newPath, value]);
    return Object.fromEntries(entries);
  };
  next.base = move(settings.base);
  next.appearance = move(settings.appearance);
  next.folderSignals = move(settings.folderSignals);
  return next;
}
