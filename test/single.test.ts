import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { FILLS, STRENGTHS, defaultSettings, normalizeSettings } from "../src/data.ts";
import type { Settings } from "../src/data.ts";
import { describeSingle, resolveRow, rowStyle } from "../src/resolve.ts";
import { applyImport, parseExport, summarizeImport } from "../src/transfer.ts";

const settings = (over: Partial<Settings> = {}): Settings => ({ ...defaultSettings(), signal: "value", ...over });
const done = { path: "a.md", file: { ctime: 0, mtime: 0, frontmatter: { status: "done" } } };
const plain = { path: "a.md", file: { ctime: 0, mtime: 0 } };
const blue = { "a.md": "blue" };
const ends = (row: typeof plain, s: Settings) => {
  const style = rowStyle(row, s, 0);
  return style && [style.left, style.right];
};

describe("single color rows", () => {
  test("fade leaves the missing end empty", () => {
    assert.deepEqual(ends(plain, settings({ base: blue })), ["var(--color-blue)", null]);
    assert.deepEqual(ends(done, settings()), [null, "var(--color-green)"]);
  });
  test("solid gives both ends the one color, for every fill and strength", () => {
    for (const fill of FILLS) {
      for (const strength of STRENGTHS) {
        const s = settings({ singleColor: "solid", fill, strength });
        assert.deepEqual(ends(plain, { ...s, base: blue }), ["var(--color-blue)", "var(--color-blue)"]);
        assert.deepEqual(ends(done, s), ["var(--color-green)", "var(--color-green)"]);
        assert.deepEqual(ends(done, { ...s, base: blue }), ["var(--color-blue)", "var(--color-green)"]);
        assert.equal(rowStyle(plain, s, 0), null);
      }
    }
  });
  test("why this color says how the other end is drawn", () => {
    const why = (row: typeof plain, s: Settings, fill: Settings["fill"] = "background") => {
      const { base, signal } = resolveRow(row, s, 0);
      return describeSingle(base, signal, fill, s);
    };
    assert.match(why(plain, settings({ base: blue }))!, /^Fade: the base color fades out toward the right/);
    assert.match(why(done, settings())!, /^Fade: the signal color fades out toward the left/);
    assert.match(why(done, settings(), "text")!, /theme's text color/);
    assert.match(why(done, settings({ singleColor: "solid" }))!, /^Solid: the signal color fills/);
    assert.equal(why(done, settings({ base: blue })), null);
    assert.equal(why(plain, settings()), null);
  });
  test("data without the setting loads as fade, and bad values are dropped", () => {
    assert.equal(normalizeSettings({ base: blue }).singleColor, "fade");
    assert.equal(normalizeSettings({ singleColor: "half" }).singleColor, "fade");
    assert.equal(normalizeSettings({ singleColor: "solid" }).singleColor, "solid");
  });
  test("a version 1 export without it still imports, and a change is listed", () => {
    const old = parseExport('{"format":"litmus-settings","version":1,"settings":{"tint":30}}');
    assert.ok(old.ok);
    const solid = settings({ singleColor: "solid" });
    assert.equal(applyImport(solid, old.data, "merge").singleColor, "solid");
    assert.equal(applyImport(solid, old.data, "replace").singleColor, "fade");
    assert.ok(summarizeImport(solid, old.data, "replace", () => true).settings.includes("singleColor"));
  });
});

describe("icons and colors are independent", () => {
  const style = (s: Settings) => rowStyle(done, s, 0)!;
  test("icons with no color", () => {
    const s = style(settings({ signal: "none", autoIcons: true }));
    assert.deepEqual([s.left, s.right, s.icon, s.iconColor], [null, null, "file-text", null]);
  });
  test("colors with no icons", () => {
    const s = style(settings({ base: blue }));
    assert.deepEqual([s.left, s.right, s.icon], ["var(--color-blue)", "var(--color-green)", null]);
  });
  test("both together", () => {
    const s = style(settings({ base: blue, autoIcons: true }));
    assert.deepEqual([s.left, s.right, s.icon, s.iconColor], [
      "var(--color-blue)",
      "var(--color-green)",
      "file-text",
      "var(--color-blue)",
    ]);
  });
  test("the icon takes the base color only, also when the signal fills the row", () => {
    const s = style(settings({ singleColor: "solid", autoIcons: true }));
    assert.deepEqual([s.left, s.iconColor], ["var(--color-green)", null]);
  });
});
