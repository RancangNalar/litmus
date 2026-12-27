import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { defaultSettings } from "../src/data.ts";
import { computeFolderRollups } from "../src/rollup.ts";
import type { Row } from "../src/resolve.ts";
import { rowStyle } from "../src/resolve.ts";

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
});
