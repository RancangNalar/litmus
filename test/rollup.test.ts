import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { defaultSettings } from "../src/data.ts";
import { pathWithAncestors } from "../src/paths.ts";
import { computeFolderRollups } from "../src/rollup.ts";
import type { Row } from "../src/resolve.ts";
import { resolveRow, rowStyle } from "../src/resolve.ts";

const NOW = Date.UTC(2026, 11, 27);
const note = (path: string, frontmatter?: Record<string, unknown>): Row => ({
  path,
  file: { ctime: NOW, mtime: NOW, frontmatter },
});

describe("folder signal roll-up", () => {
  test("bubbles highest-priority value entry and counts ties across nested folders", () => {
    const s = { ...defaultSettings(), signal: "value" as const, folderRollup: true };
    const files = [
      note("Studio/Sub/A.md", { status: "blocked" }),
      note("Studio/Sub/B.md", { status: "blocked" }),
      note("Studio/C.md", { status: "in-progress" }),
      note("Personal/D.md", { status: "done" }),
    ];
    const rollups = computeFolderRollups(files, s, NOW);
    const studio = rollups.get("Studio");
    assert.ok(studio);
    assert.deepEqual(studio.paint, { color: "red" });
    assert.equal(studio.count, 2);
    assert.equal(studio.badge, "!");

    const style = rowStyle({ path: "Studio" }, s, NOW, () => true, studio);
    assert.equal(style?.right, "var(--color-red)");
    assert.equal(style?.badge, "!");

    assert.deepEqual(rollups.get("Personal")?.paint, { color: "green" });
    assert.equal(rollups.get("Personal")?.count, 1);
  });

  test("ignores age signals and respects disabled folderRollup toggle", () => {
    const age = { ...defaultSettings(), signal: "modified" as const, folderRollup: true };
    assert.equal(computeFolderRollups([note("Studio/A.md")], age, NOW).size, 0);

    const off = { ...defaultSettings(), signal: "value" as const, folderRollup: false };
    assert.equal(computeFolderRollups([note("Studio/A.md", { status: "blocked" })], off, NOW).size, 0);
  });

  test("sums open tasks across descendants regardless of order, caps at 99+, and respects taskCountBadge", () => {
    const taskNote = (path: string, open: number, done = 0): Row => ({
      path,
      file: { ctime: NOW, mtime: NOW, tasks: { open, done } },
    });
    const on = { ...defaultSettings(), signal: "tasks" as const, folderRollup: true, taskCountBadge: true };
    const forward = computeFolderRollups([taskNote("A/Sub/1.md", 2), taskNote("A/2.md", 5)], on, NOW);
    const reverse = computeFolderRollups([taskNote("A/2.md", 5), taskNote("A/Sub/1.md", 2)], on, NOW);
    assert.equal(forward.get("A")?.badge, "7");
    assert.equal(reverse.get("A")?.badge, "7");
    assert.equal(forward.get("A/Sub")?.badge, "2");

    const capped = computeFolderRollups([taskNote("A/1.md", 60), taskNote("A/2.md", 50)], on, NOW);
    assert.equal(capped.get("A")?.badge, "99+");

    const noBadge = { ...on, taskCountBadge: false };
    assert.equal(computeFolderRollups([taskNote("A/1.md", 3)], noBadge, NOW).get("A")?.badge, "");
  });

  test("resolveRow reports rollup reason on folders and pathWithAncestors lists parents", () => {
    const s = { ...defaultSettings(), signal: "value" as const, folderRollup: true };
    const rollups = computeFolderRollups([note("Studio/Sub/A.md", { status: "blocked" })], s, NOW);
    const resolved = resolveRow({ path: "Studio" }, s, NOW, rollups.get("Studio"));
    assert.equal(resolved.signal.reason.type, "rollup");
    if (resolved.signal.reason.type === "rollup") {
      assert.equal(resolved.signal.reason.fromPath, "Studio/Sub/A.md");
      assert.equal(resolved.signal.reason.count, 1);
    }
    assert.deepEqual(pathWithAncestors("Studio/Sub/A.md"), ["Studio/Sub/A.md", "Studio/Sub", "Studio"]);
    assert.deepEqual(pathWithAncestors("Root.md"), ["Root.md"]);
  });
});
