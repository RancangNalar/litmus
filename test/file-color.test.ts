import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { defaultSettings } from "../src/data.ts";
import { applyFileColorImport, normalizeHex, parseFileColor, summarizeFileColorImport } from "../src/file-color.ts";

const sampleData = JSON.stringify({
  cascadeColors: true,
  colorBackground: true,
  palette: [
    { id: "p1", name: "Work", value: "#3A7BD5" },
    { id: "p2", name: "Ideas", value: "#f90" },
    { id: "bad", name: "Broken", value: "not-a-color" },
  ],
  fileColors: [
    { path: "Studio", color: "p1" },
    { path: "/Personal/Ideas.md/", color: "p2" },
    { path: "Missing.md", color: "p1" },
    { path: "UnknownColor.md", color: "nope" },
    { path: "BrokenColor.md", color: "bad" },
    { path: "", color: "p1" },
  ],
});

describe("File Color import", () => {
  test("normalizes 6-digit and 3-digit hex colors", () => {
    assert.equal(normalizeHex("#3A7BD5"), "#3a7bd5");
    assert.equal(normalizeHex("  #f90  "), "#ff9900");
    assert.equal(normalizeHex("#12345"), null);
    assert.equal(normalizeHex("blue"), null);
    assert.equal(normalizeHex(42), null);
  });

  test("parses palette and assignments, skipping invalid entries", () => {
    const parsed = parseFileColor(sampleData);
    assert.ok(parsed.ok);
    assert.equal(parsed.data.paletteCount, 2);
    assert.equal(parsed.data.skipped, 3);
    assert.equal(parsed.data.colorBackground, true);
    assert.deepEqual(parsed.data.base, {
      Studio: "#3a7bd5",
      "Personal/Ideas.md": "#ff9900",
      "Missing.md": "#3a7bd5",
    });
    assert.equal(parsed.data.entries[0].paletteName, "Work");
    assert.equal(parsed.data.entries[1].paletteName, "Ideas");
  });

  test("refuses invalid JSON, Litmus exports, and unrelated files", () => {
    assert.equal(parseFileColor("{").ok, false);
    assert.equal(parseFileColor('{"format":"litmus-settings","version":1,"settings":{}}').ok, false);
    assert.equal(parseFileColor('{"base":{"A":"red"}}').ok, false);
    assert.equal(parseFileColor("[]").ok, false);
  });

  test("merge and replace preserve non-base settings and report missing paths", () => {
    const current = {
      ...defaultSettings(),
      signal: "value" as const,
      tint: 40,
      base: { Existing: "green", Studio: "blue" },
    };
    const parsed = parseFileColor(sampleData);
    assert.ok(parsed.ok);

    const merged = applyFileColorImport(current, parsed.data, "merge");
    assert.deepEqual(merged.base, {
      Existing: "green",
      Studio: "#3a7bd5",
      "Personal/Ideas.md": "#ff9900",
      "Missing.md": "#3a7bd5",
    });
    assert.equal(merged.signal, "value");
    assert.equal(merged.tint, 40);

    const replaced = applyFileColorImport(current, parsed.data, "replace");
    assert.deepEqual(replaced.base, parsed.data.base);
    assert.equal(replaced.signal, "value");

    const exists = (path: string) => path !== "Missing.md";
    const mergeSummary = summarizeFileColorImport(current, parsed.data, "merge", exists);
    assert.deepEqual(mergeSummary.rows, { added: 2, changed: 1, removed: 0 });
    assert.deepEqual(mergeSummary.missing, ["Missing.md"]);
    assert.equal(mergeSummary.skipped, 3);
    assert.equal(mergeSummary.paletteCount, 2);
    assert.equal(mergeSummary.importedCount, 3);

    const replaceSummary = summarizeFileColorImport(current, parsed.data, "replace", exists);
    assert.deepEqual(replaceSummary.rows, { added: 2, changed: 1, removed: 1 });
  });

  test("hostile keys stay plain own properties", () => {
    const parsed = parseFileColor(
      JSON.stringify({
        palette: [{ id: "p1", name: "Red", value: "#ff0000" }],
        fileColors: [
          { path: "__proto__", color: "p1" },
          { path: "constructor", color: "p1" },
        ],
      }),
    );
    assert.ok(parsed.ok);
    for (const mode of ["merge", "replace"] as const) {
      const next = applyFileColorImport(defaultSettings(), parsed.data, mode);
      assert.equal(Object.getPrototypeOf(next.base), Object.prototype);
      assert.ok(Object.keys(next.base).includes("__proto__"));
      assert.ok(Object.keys(next.base).includes("constructor"));
    }
    const summary = summarizeFileColorImport(defaultSettings(), parsed.data, "merge", () => false);
    assert.equal(summary.missing.length, 2);
  });
});
