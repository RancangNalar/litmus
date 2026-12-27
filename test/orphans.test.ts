import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { defaultSettings } from "../src/data.ts";
import { findOrphans, pruneOrphans, relinkOrphan } from "../src/orphans.ts";

describe("orphaned paths", () => {
  const settings = () => ({
    ...defaultSettings(),
    base: { "Keep.md": "blue", "Gone.md": "red", OldFolder: "green" },
    appearance: { "Keep.md": { fill: "top" as const }, "Gone.md": { strength: "bold" as const }, "StyleOnly.md": { fill: "text" as const } },
  });
  const exists = (p: string) => p === "Keep.md";

  test("finds missing paths across base and appearance sorted alphabetically", () => {
    const orphans = findOrphans(settings(), exists);
    assert.deepEqual(orphans.map((o) => o.path), ["Gone.md", "OldFolder", "StyleOnly.md"]);
    assert.equal(orphans[0].hasBase, true);
    assert.equal(orphans[0].hasAppearance, true);
    assert.equal(orphans[1].hasAppearance, false);
    assert.equal(orphans[2].hasBase, false);
  });

  test("prunes only selected paths without mutating input", () => {
    const before = settings();
    const after = pruneOrphans(before, ["Gone.md", "StyleOnly.md"]);
    assert.deepEqual(Object.keys(after.base).sort(), ["Keep.md", "OldFolder"]);
    assert.deepEqual(Object.keys(after.appearance), ["Keep.md"]);
    assert.equal(Object.keys(before.base).length, 3);
  });

  test("relinks old path to new path safely", () => {
    const before = settings();
    const after = relinkOrphan(before, "Gone.md", "Moved.md");
    assert.equal(after.base["Gone.md"], undefined);
    assert.equal(after.base["Moved.md"], "red");
    assert.deepEqual(after.appearance["Moved.md"], { strength: "bold" });
    assert.equal(Object.getPrototypeOf(after.base), Object.prototype);
  });

  test("handles hostile keys safely", () => {
    const hostile = {
      ...defaultSettings(),
      base: Object.fromEntries([["__proto__", "red"]]),
    };
    const next = relinkOrphan(hostile, "__proto__", "Safe.md");
    assert.equal(Object.getPrototypeOf(next.base), Object.prototype);
    assert.equal(next.base["Safe.md"], "red");
  });
});
