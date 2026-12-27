// Bubbles the highest-priority actionable note signal up to ancestor folders. Pure: no `obsidian` import.
import { trimBadge } from "./data.ts";
import type { Settings } from "./data.ts";
import { resolveSignal } from "./resolve.ts";
import type { Paint, Row, SignalReason, SignalResult } from "./resolve.ts";

export interface RollupSummary {
  paint: Paint;
  badge: string;
  count: number;
  fromPath: string;
  reason: SignalReason;
}

/** Higher means more urgent. Age gradients and none return 0 so folders stay quiet. */
export function signalPriority(signal: SignalResult, settings: Settings): number {
  if (!signal.paint) return 0;
  const { reason } = signal;
  if (reason.type === "date") return reason.state === "overdue" ? 100 : reason.state === "soon" ? 60 : 0;
  if (reason.type === "value" && reason.state === "match") {
    const idx = settings.values.findIndex((e) => e.value.trim().toLowerCase() === reason.value.trim().toLowerCase());
    return idx >= 0 ? Math.max(1, 90 - idx) : 50;
  }
  if (reason.type === "tag" && reason.state === "match") {
    const idx = settings.tags.findIndex((e) => e.value.trim().replace(/^#+/, "").toLowerCase() === reason.tag);
    return idx >= 0 ? Math.max(1, 90 - idx) : 50;
  }
  if (reason.type === "tasks" && reason.open > 0) return 70;
  return 0;
}

/** Computes a folder -> highest-priority descendant summary in a single pass over all files. */
export function computeFolderRollups(
  files: readonly Row[],
  settings: Settings,
  now: number,
): Map<string, RollupSummary> {
  const result = new Map<string, { priority: number; taskTotal: number; summary: RollupSummary }>();
  if (!settings.folderRollup) return new Map();

  for (const row of files) {
    if (!row.file) continue;
    const signal = resolveSignal(row, settings, now);
    const priority = signalPriority(signal, settings);
    if (priority <= 0 || !signal.paint) continue;
    const openTasks = signal.reason.type === "tasks" ? signal.reason.open : 0;

    let at = row.path;
    for (;;) {
      const slash = at.lastIndexOf("/");
      if (slash <= 0) break;
      at = at.slice(0, slash);
      const current = result.get(at);
      if (!current || priority > current.priority) {
        result.set(at, {
          priority,
          taskTotal: openTasks,
          summary: {
            paint: signal.paint,
            badge: signal.badge,
            count: 1,
            fromPath: row.path,
            reason: signal.reason,
          },
        });
      } else if (priority === current.priority) {
        current.summary.count++;
        if (current.summary.reason.type === "tasks" && signal.reason.type === "tasks") {
          current.taskTotal += openTasks;
        }
      }
    }
  }

  const out = new Map<string, RollupSummary>();
  for (const [folder, entry] of result) {
    const s = entry.summary;
    const badge =
      s.reason.type === "tasks"
        ? settings.taskCountBadge
          ? entry.taskTotal > 99
            ? "99+"
            : String(entry.taskTotal)
          : ""
        : trimBadge(s.badge || (s.count > 1 ? String(s.count) : ""));
    out.set(folder, { ...s, badge });
  }
  return out;
}
