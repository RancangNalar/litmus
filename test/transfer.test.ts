import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { defaultSettings } from "../src/data.ts";
import type { Settings } from "../src/data.ts";
import { applyImport, parseExport, serializeSettings, summarizeImport } from "../src/transfer.ts";
import type { Imported } from "../src/transfer.ts";

const current = (): Settings => ({
  ...defaultSettings(),
  base: { A: "red", B: "blue" },
  appearance: { A: { fill: "top" } },
});

function data(settings: Record<string, unknown>): Imported {
  const parsed = parseExport(JSON.stringify({ format: "litmus-settings", version: 1, settings }));
  assert.ok(parsed.ok);
  return parsed.data;
}

describe("export", () => {
  test("round trip", () => {
    const parsed = parseExport(serializeSettings(current(), true));
    assert.ok(parsed.ok);
    assert.deepEqual(applyImport(defaultSettings(), parsed.data, "replace"), current());
  });
  test("per row choices can be left out, and then survive a replace", () => {
    const json = serializeSettings(current(), false);
    assert.ok(!json.includes('"base"') && !json.includes('"appearance"'));
    const parsed = parseExport(json);
    assert.ok(parsed.ok);
    assert.deepEqual(applyImport(current(), parsed.data, "replace").base, current().base);
  });
});

describe("refusals", () => {
  const refused = [
    "",
    "{",
    "[]",
    "null",
    '{"base":{}}',
    '{"format":"other","version":1,"settings":{}}',
    '{"format":"litmus-settings","version":2,"settings":{}}',
    '{"format":"litmus-settings","version":"1","settings":{}}',
    '{"format":"litmus-settings","version":0,"settings":{}}',
    '{"format":"litmus-settings","version":1,"settings":[]}',
  ];
  test("foreign, damaged and newer files", () => {
    for (const text of refused) assert.equal(parseExport(text).ok, false, text);
  });
});

describe("merge and replace", () => {
  const incoming = () =>
    data({
      base: { B: "green", C: "pink" },
      appearance: { A: { strength: "bold" } },
      tint: 40,
      values: [
        { value: "DONE", color: "blue", badge: "ok" },
        { value: "new", color: "pink" },
      ],
    });
  test("merge", () => {
    const before = current();
    const next = applyImport(before, incoming(), "merge");
    assert.deepEqual(next.base, { A: "red", B: "green", C: "pink" });
    assert.deepEqual(next.appearance, { A: { strength: "bold" } });
    assert.equal(next.tint, 40);
    assert.deepEqual(next.values.map((v) => v.value), ["blocked", "in-progress", "DONE", "new"]);
    assert.deepEqual(before, current());
  });
  test("replace", () => {
    const next = applyImport(current(), incoming(), "replace");
    assert.deepEqual(next.base, { B: "green", C: "pink" });
    assert.equal(next.values.length, 2);
  });
  test("merge keeps what the file does not mention or gets wrong", () => {
    const before = { ...current(), signal: "value" as const };
    const next = applyImport(before, data({ signal: "weather" }), "merge");
    assert.deepEqual(next, before);
  });
  test("summary", () => {
    const exists = (path: string) => path !== "C";
    assert.deepEqual(summarizeImport(current(), incoming(), "merge", exists), {
      settings: ["values", "tint"],
      rows: { added: 1, changed: 2, removed: 0 },
      values: { added: 1, changed: 1, removed: 0 },
      missing: 1,
    });
    const replaced = summarizeImport(current(), incoming(), "replace", exists);
    assert.deepEqual(replaced.rows, { added: 1, changed: 2, removed: 0 });
    assert.equal(replaced.values.removed, 2);
  });
  test("hostile keys stay plain data", () => {
    const parsed = parseExport(
      '{"format":"litmus-settings","version":1,"settings":{"__proto__":{"tint":50},' +
        '"base":{"__proto__":"red","constructor":"blue"},"appearance":{"__proto__":{"fill":"top"}}}}',
    );
    assert.ok(parsed.ok);
    for (const mode of ["merge", "replace"] as const) {
      const next = applyImport(current(), parsed.data, mode);
      assert.equal(next.tint, 25);
      assert.equal(Object.getPrototypeOf(next.base), Object.prototype);
      assert.equal(Object.getPrototypeOf(next.appearance), Object.prototype);
      assert.ok(Object.keys(next.base).includes("__proto__"));
      assert.equal(({} as Record<string, unknown>).fill, undefined);
    }
    assert.equal(summarizeImport(current(), parsed.data, "merge", () => false).missing, 2);
  });
});
