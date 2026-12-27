// Previews how edits to value property settings affect vault notes. Pure: no `obsidian` import.
import type { Settings, ValueEntry } from "./data.ts";
import { resolveSignal, rowStyle } from "./resolve.ts";
import type { Row, RowStyle } from "./resolve.ts";

export type ChangeKind = "added" | "changed" | "removed";

export interface RowChange {
  path: string;
  kind: ChangeKind;
  before: RowStyle | null;
  after: RowStyle | null;
}

export interface PreviewResult {
  total: number;
  changed: RowChange[];
  added: number;
  updated: number;
  removed: number;
}

function signature(style: RowStyle | null): string {
  if (!style) return "";
  return JSON.stringify([
    style.left,
    style.right,
    style.badge,
    style.icon,
    style.iconColor,
    style.fill,
    style.strength,
  ]);
}

function hasSignalVisual(row: Row, settings: Settings, now: number): boolean {
  const signal = resolveSignal(row, settings, now);
  return signal.paint !== null || signal.badge !== "" || (settings.autoIcons && signal.icon !== "");
}

/** Compares two Settings objects across file rows and returns every note whose visual output changes. */
export function previewValueChanges(
  rows: readonly Row[],
  before: Settings,
  after: Settings,
  now: number,
  knownIcon: (id: string) => boolean = () => true,
): PreviewResult {
  const changed: RowChange[] = [];
  let added = 0;
  let updated = 0;
  let removed = 0;

  for (const row of rows) {
    if (!row.file) continue;
    const prevStyle = rowStyle(row, before, now, knownIcon);
    const nextStyle = rowStyle(row, after, now, knownIcon);
    if (signature(prevStyle) === signature(nextStyle)) continue;

    const hadSignal = hasSignalVisual(row, before, now);
    const hasSignal = hasSignalVisual(row, after, now);
    let kind: ChangeKind;
    if (!hadSignal && hasSignal) {
      kind = "added";
      added++;
    } else if (hadSignal && !hasSignal) {
      kind = "removed";
      removed++;
    } else {
      kind = "changed";
      updated++;
    }
    changed.push({ path: row.path, kind, before: prevStyle, after: nextStyle });
  }

  changed.sort((a, b) => a.path.localeCompare(b.path));
  return { total: changed.length, changed, added, updated, removed };
}

/** True when the trimmed property name and every value entry match in order. */
export function valuesEqual(
  aProp: string,
  aValues: readonly ValueEntry[],
  bProp: string,
  bValues: readonly ValueEntry[],
): boolean {
  if (aProp.trim() !== bProp.trim()) return false;
  if (aValues.length !== bValues.length) return false;
  for (let i = 0; i < aValues.length; i++) {
    const a = aValues[i];
    const b = bValues[i];
    if (a.value !== b.value || a.color !== b.color || a.badge !== b.badge || a.icon !== b.icon) {
      return false;
    }
  }
  return true;
}
