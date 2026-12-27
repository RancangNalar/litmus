import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { defaultSettings, normalizeSettings } from "../src/data.ts";
import { tabFilePath } from "../src/tabs-logic.ts";

describe("open tab coloring", () => {
  test("prefers active FileView path, falls back to deferred view state", () => {
    assert.equal(tabFilePath("Studio/Brief.md", { file: "Other.md" }), "Studio/Brief.md");
    assert.equal(tabFilePath(null, { file: "Studio/Tasks.md" }), "Studio/Tasks.md");
    assert.equal(tabFilePath(undefined, { file: "Personal/Review.md" }), "Personal/Review.md");
  });

  test("returns null for non-file or empty states", () => {
    assert.equal(tabFilePath(null, null), null);
    assert.equal(tabFilePath("", {}), null);
    assert.equal(tabFilePath(null, { file: "" }), null);
    assert.equal(tabFilePath(null, { file: 123 }), null);
  });

  test("colorTabs defaults to true and normalizes safely", () => {
    assert.equal(defaultSettings().colorTabs, true);
    assert.equal(normalizeSettings({ colorTabs: false }).colorTabs, false);
    assert.equal(normalizeSettings({ colorTabs: 1 }).colorTabs, true);
  });
});
