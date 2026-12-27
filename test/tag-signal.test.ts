import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { defaultSettings, normalizeSettings } from "../src/data.ts";
import { previewValueChanges } from "../src/preview.ts";
import { collectTags, resolveSignal } from "../src/resolve.ts";
import type { Row } from "../src/resolve.ts";

const NOW = Date.UTC(2026, 11, 27);

function note(path: string, frontmatter?: Record<string, unknown>, tags?: string[]): Row {
  return { path, file: { ctime: NOW, mtime: NOW, frontmatter, tags } };
}

describe("tag signal", () => {
  test("collects and normalizes tags from frontmatter and inline body", () => {
    assert.deepEqual(
      collectTags({ tags: ["#Blocked", "review, done"] }, ["#BLOCKED", "#Area/Sub"]),
      ["blocked", "review", "done", "area/sub"],
    );
    assert.deepEqual(collectTags({ tag: "urgent" }), ["urgent"]);
    assert.deepEqual(collectTags(), []);
  });

  test("matches tags in rule order and supports nested matching toggle", () => {
    const s = {
      ...defaultSettings(),
      signal: "tag" as const,
      tagMatchNested: true,
      tags: [
        { value: "#blocked", color: "red", badge: "!", icon: "alert-circle" },
        { value: "status", color: "blue", badge: "", icon: "" },
      ],
    };
    const r1 = resolveSignal(note("A.md", undefined, ["#status/active", "#blocked"]), s, NOW);
    assert.deepEqual(r1.paint, { color: "red" });
    assert.equal(r1.badge, "!");
    assert.deepEqual(r1.reason, { type: "tag", state: "match", tag: "blocked" });

    const r2 = resolveSignal(note("B.md", { tags: ["status/in-progress"] }), s, NOW);
    assert.deepEqual(r2.paint, { color: "blue" });

    const strict = { ...s, tagMatchNested: false };
    const r3 = resolveSignal(note("B.md", { tags: ["status/in-progress"] }), strict, NOW);
    assert.equal(r3.paint, null);
    assert.deepEqual(r3.reason, { type: "tag", state: "nomatch" });

    const missing = resolveSignal(note("C.md"), s, NOW);
    assert.deepEqual(missing.reason, { type: "tag", state: "missing" });
  });

  test("previews tag changes and normalizes settings defaults", () => {
    const before = { ...defaultSettings(), signal: "tag" as const };
    const after = {
      ...before,
      tags: [
        { value: "blocked", color: "orange", badge: "!!", icon: "" },
        { value: "waiting", color: "purple", badge: "W", icon: "" },
      ],
    };
    const rows = [
      note("A.md", undefined, ["#blocked"]),
      note("B.md", undefined, ["#waiting"]),
      note("C.md", undefined, ["#done"]),
    ];
    const preview = previewValueChanges(rows, before, after, NOW);
    assert.equal(preview.total, 3);
    assert.equal(preview.added, 1);
    assert.equal(preview.updated, 1);
    assert.equal(preview.removed, 1);
    assert.equal(normalizeSettings({}).tagMatchNested, true);
    assert.equal(normalizeSettings({ tagMatchNested: false }).tagMatchNested, false);
  });
});
