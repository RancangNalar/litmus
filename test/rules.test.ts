import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { OFF, PALETTE_PREFIX, normalizeSettings } from "../src/data.ts";
import { resolveBase } from "../src/resolve.ts";
import { matchBaseRule, matchPathPattern } from "../src/rules.ts";

describe("filename and path auto-base rules", () => {
  test("matches basename and path globs case-insensitively", () => {
    assert.equal(matchPathPattern("Archive", "Work/Archive"), true);
    assert.equal(matchPathPattern("*_draft.md", "Studio/Plan_Draft.md"), true);
    assert.equal(matchPathPattern("Clients/*", "Clients/Acme"), true);
    assert.equal(matchPathPattern("Clients/*", "Clients/Acme/Note.md"), false);
    assert.equal(matchPathPattern("**/Archive", "A/B/Archive"), true);
    assert.equal(matchPathPattern("Studio/**/*.md", "Studio/Sub/Note.md"), true);
    assert.equal(matchPathPattern("", "Studio/Note.md"), false);
  });

  test("respects target filter and linked named palette swatches", () => {
    const palette = [{ id: "client", name: "Client", color: "#3a7bd5" }];
    const rules = [
      { pattern: "Clients/*", color: `${PALETTE_PREFIX}client`, target: "folder" as const },
      { pattern: "*_draft.md", color: "yellow", target: "file" as const },
    ];
    assert.equal(matchBaseRule("Clients/Acme", true, rules, palette)?.color, "#3a7bd5");
    assert.equal(matchBaseRule("Clients/readme.md", false, rules, palette), null);
    assert.equal(matchBaseRule("Studio/post_draft.md", false, rules, palette)?.color, "yellow");
    assert.equal(matchBaseRule("Studio/post_draft.md", true, rules, palette), null);
  });

  test("manual choices and off override rules, while deeper rules beat parent choices", () => {
    const rules = [{ pattern: "Archive", color: "#777777", target: "folder" as const }];
    assert.equal(resolveBase("Studio/Archive/Old.md", { Studio: "blue" }, [], rules, false).color, "#777777");
    assert.equal(resolveBase("Studio/Archive/Old.md", { Studio: "blue" }, [], rules, false).source, "inherited-rule");
    assert.equal(
      resolveBase("Studio/Archive", { "Studio/Archive": "purple" }, [], rules, true).color,
      "purple",
    );
    assert.equal(resolveBase("Studio/Archive/Old.md", { "Studio/Archive": OFF }, [], rules, false).color, null);
    assert.equal(
      normalizeSettings({ baseRules: [{ pattern: "Archive", color: "red", target: "folder" }, { pattern: "x", color: "bad" }] })
        .baseRules.length,
      1,
    );
  });
});
