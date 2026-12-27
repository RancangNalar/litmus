import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { PALETTE_PREFIX, defaultSettings, formatColorToken, normalizeSettings, resolveColorToken } from "../src/data.ts";
import { resolveBase, rowStyle } from "../src/resolve.ts";
import { applyImport, parseExport, serializeSettings } from "../src/transfer.ts";

describe("linked named palette", () => {
  test("resolves swatches live and falls back cleanly when deleted", () => {
    const palette = [{ id: "client-a", name: "Client A", color: "#3a7bd5" }];
    const ref = `${PALETTE_PREFIX}client-a`;
    assert.equal(resolveColorToken(ref, palette), "#3a7bd5");
    assert.equal(formatColorToken(ref, palette), "Client A (#3a7bd5)");
    assert.equal(resolveColorToken(ref, []), null);

    const s = { ...defaultSettings(), palette, base: { Work: ref }, signal: "none" as const };
    assert.equal(resolveBase("Work/Note.md", s.base, s.palette).color, "#3a7bd5");
    assert.equal(rowStyle({ path: "Work" }, s, 0)?.left, "#3a7bd5");

    const updated = { ...s, palette: [{ id: "client-a", name: "Client A", color: "purple" }] };
    assert.equal(resolveBase("Work/Note.md", updated.base, updated.palette).color, "purple");

    const deleted = { ...s, palette: [] };
    assert.equal(resolveBase("Work/Note.md", deleted.base, deleted.palette).color, null);
    assert.equal(rowStyle({ path: "Work" }, deleted, 0), null);
  });

  test("round trips and merges palette swatches in export/import", () => {
    const s = {
      ...defaultSettings(),
      palette: [{ id: "p1", name: "Alpha", color: "#112233" }],
      base: { Alpha: `${PALETTE_PREFIX}p1` },
    };
    const parsed = parseExport(serializeSettings(s, true));
    assert.ok(parsed.ok);
    const merged = applyImport(
      { ...defaultSettings(), palette: [{ id: "p2", name: "Beta", color: "green" }] },
      parsed.data,
      "merge",
    );
    assert.deepEqual(merged.palette.map((p) => p.id), ["p2", "p1"]);
    assert.equal(merged.base.Alpha, `${PALETTE_PREFIX}p1`);
    assert.deepEqual(normalizeSettings({ palette: [{ id: "p1", name: "Bad", color: "nope" }, { id: "", color: "red" }] }).palette, [
      { id: "p1", name: "Bad", color: "blue" },
    ]);
  });
});
