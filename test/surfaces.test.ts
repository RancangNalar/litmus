import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { defaultSettings, normalizeSettings } from "../src/data.ts";
import { resolveSearchPath, resolveSuggestionPath } from "../src/surfaces-logic.ts";

describe("Quick Switcher and Search path resolution", () => {
  const files = new Set(["Root.md", "Studio/Tasks.md", "Studio/Release/Checklist.md", "Assets/logo.png"]);
  const exists = (p: string) => files.has(p);

  test("resolves nested notes, root notes, and non-markdown files", () => {
    assert.equal(resolveSuggestionPath("Checklist", "Studio/Release", exists), "Studio/Release/Checklist.md");
    assert.equal(resolveSuggestionPath("Root", "", exists), "Root.md");
    assert.equal(resolveSuggestionPath("logo.png", "Assets", exists), "Assets/logo.png");
    assert.equal(resolveSuggestionPath("Tasks", "Studio", exists), "Studio/Tasks.md");
  });

  test("refuses non-file command palette suggestions", () => {
    assert.equal(resolveSuggestionPath("Export settings", "", exists), null);
    assert.equal(resolveSuggestionPath("Litmus: Set base color", "", exists), null);
    assert.equal(resolveSuggestionPath("", "Studio", exists), null);
  });

  test("resolves search file labels", () => {
    assert.equal(resolveSearchPath("Studio/Tasks.md", exists), "Studio/Tasks.md");
    assert.equal(resolveSearchPath("Studio/Tasks", exists), "Studio/Tasks.md");
    assert.equal(resolveSearchPath("Missing/Note", exists), null);
  });

  test("defaults colorQuickSwitcher and colorSearch to true", () => {
    assert.equal(defaultSettings().colorQuickSwitcher, true);
    assert.equal(defaultSettings().colorSearch, true);
    assert.equal(normalizeSettings({ colorQuickSwitcher: false }).colorQuickSwitcher, false);
    assert.equal(normalizeSettings({ colorSearch: false }).colorSearch, false);
  });
});
