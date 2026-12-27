import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { defaultSettings, normalizeSettings } from "../src/data.ts";
import { countTasks, resolveSignal } from "../src/resolve.ts";
import { computeFolderRollups } from "../src/rollup.ts";

const NOW = Date.UTC(2026, 11, 27);

describe("unchecked-task signal", () => {
  test("counts open and done tasks and ignores plain bullets", () => {
    assert.deepEqual(
      countTasks([{}, { task: " " }, { task: " " }, { task: "x" }, { task: "-" }]),
      { open: 2, done: 2 },
    );
    assert.deepEqual(countTasks(undefined), { open: 0, done: 0 });
  });

  test("colors open tasks with count badge up to 99+, all done, and empty notes", () => {
    const s = { ...defaultSettings(), signal: "tasks" as const, taskCountBadge: true };
    const open = resolveSignal({ path: "A.md", file: { ctime: NOW, mtime: NOW, tasks: { open: 3, done: 1 } } }, s, NOW);
    assert.deepEqual(open.paint, { color: "orange" });
    assert.equal(open.badge, "3");

    const capped = resolveSignal({ path: "B.md", file: { ctime: NOW, mtime: NOW, tasks: { open: 120, done: 0 } } }, s, NOW);
    assert.equal(capped.badge, "99+");

    const noBadge = resolveSignal(
      { path: "A.md", file: { ctime: NOW, mtime: NOW, tasks: { open: 2, done: 0 } } },
      { ...s, taskCountBadge: false },
      NOW,
    );
    assert.equal(noBadge.badge, "");

    const done = resolveSignal({ path: "C.md", file: { ctime: NOW, mtime: NOW, tasks: { open: 0, done: 4 } } }, s, NOW);
    assert.deepEqual(done.paint, { color: "green" });
    assert.equal(done.badge, "");

    const none = resolveSignal({ path: "D.md", file: { ctime: NOW, mtime: NOW, tasks: { open: 0, done: 0 } } }, s, NOW);
    assert.equal(none.paint, null);
  });

  test("rolls up open tasks to parent folders and normalizes settings", () => {
    const s = { ...defaultSettings(), signal: "tasks" as const, folderRollup: true };
    const rollups = computeFolderRollups(
      [
        { path: "Studio/A.md", file: { ctime: NOW, mtime: NOW, tasks: { open: 2, done: 0 } } },
        { path: "Studio/B.md", file: { ctime: NOW, mtime: NOW, tasks: { open: 0, done: 5 } } },
      ],
      s,
      NOW,
    );
    assert.deepEqual(rollups.get("Studio")?.paint, { color: "orange" });
    assert.equal(normalizeSettings({}).taskCountBadge, true);
    assert.equal(normalizeSettings({ taskCountBadge: false }).taskCountBadge, false);
  });
});
