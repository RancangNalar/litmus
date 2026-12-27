// Edits the per-row records (base choices and appearance overrides). Pure: no `obsidian` import.
import type { Appearance, AppearanceOverrides, BaseChoice, BaseChoices, Fill, Strength } from "./data.ts";

/** True for `root` itself and anything inside it. "Workshop" is not inside "Work". */
const within = (path: string, root: string) => path === root || path.startsWith(root + "/");

/** A cheap check first: most rename and delete events touch no stored choice. */
const touches = (choices: object, root: string) => Object.keys(choices).some((path) => within(path, root));

/** Returns the same object when nothing changed. */
export function renameChoices<T>(choices: Record<string, T>, oldPath: string, newPath: string): Record<string, T> {
  if (!touches(choices, oldPath)) return choices;
  const entries = Object.entries(choices);
  const moved = entries.filter(([path]) => within(path, oldPath));
  return Object.fromEntries([
    ...entries.filter(([path]) => !within(path, oldPath)),
    ...moved.map(([path, choice]) => [newPath + path.slice(oldPath.length), choice] as const),
  ]);
}

/** Returns the same object when nothing changed. */
export function deleteChoices<T>(choices: Record<string, T>, deleted: string): Record<string, T> {
  if (!touches(choices, deleted)) return choices;
  return Object.fromEntries(Object.entries(choices).filter(([path]) => !within(path, deleted)));
}

/**
 * Moves one file's choice, or drops it when `newPath` is null. A file has nothing inside it, so this
 * changes the record in place instead of copying it: deleting a folder sends one event per file.
 * Returns whether there was a choice.
 */
export function moveFile<T>(choices: Record<string, T>, path: string, newPath: string | null): boolean {
  if (!Object.prototype.hasOwnProperty.call(choices, path)) return false;
  const value = choices[path];
  delete choices[path];
  // Defines a plain own property, even for a name such as "__proto__".
  if (newPath !== null) {
    Object.defineProperty(choices, newPath, { value, writable: true, enumerable: true, configurable: true });
  }
  return true;
}

/** `null` removes the rows' own choice, so they inherit again. */
export function setBase(choices: BaseChoices, paths: string[], choice: BaseChoice | null): BaseChoices {
  const out = new Map(Object.entries(choices));
  for (const path of paths) {
    if (choice === null) out.delete(path);
    else out.set(path, choice);
  }
  return Object.fromEntries(out);
}

/** A field left out is not touched; `null` means "Default". */
export interface AppearancePatch {
  fill?: Fill | null;
  strength?: Strength | null;
}

export function setAppearance(
  overrides: AppearanceOverrides,
  paths: string[],
  patch: AppearancePatch,
): AppearanceOverrides {
  const out = new Map(Object.entries(overrides));
  for (const path of paths) {
    const next: Appearance = { ...out.get(path) };
    if (patch.fill === null) delete next.fill;
    else if (patch.fill) next.fill = patch.fill;
    if (patch.strength === null) delete next.strength;
    else if (patch.strength) next.strength = patch.strength;
    if (next.fill || next.strength) out.set(path, next);
    else out.delete(path);
  }
  return Object.fromEntries(out);
}

/** Returns `path` followed by each ancestor folder path up to (excluding) the vault root. */
export function pathWithAncestors(path: string): string[] {
  const out: string[] = [path];
  let at = path;
  for (;;) {
    const slash = at.lastIndexOf("/");
    if (slash <= 0) break;
    at = at.slice(0, slash);
    out.push(at);
  }
  return out;
}

/** Parses a negative inline pixel margin (e.g. "-17px") into a positive indent offset. */
export function indentOffset(marginInlineStart: string, marginLeft = ""): number {
  const raw = (marginInlineStart || marginLeft || "").trim();
  const match = /^-(\d+(?:\.\d+)?)px$/i.exec(raw);
  if (!match) return 0;
  const value = Number(match[1]);
  return Number.isFinite(value) && value > 0 ? value : 0;
}
