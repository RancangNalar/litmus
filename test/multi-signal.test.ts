import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { defaultSettings, normalizeSettings } from "../src/data.ts";
import { findOrphans, pruneOrphans, relinkOrphan } from "../src/orphans.ts";
import { resolveSignal, resolveSignalSource } from "../src/resolve.ts";
import { applyImport, parseExport, serializeSettings } from "../src/transfer.ts";

const NOW = Date.UTC(2026, 11, 27);

describe("per-folder signals and fallback chain", () => {
  test("nearest folder override wins over vault default and ignores sibling prefix", () => {
    const s = {
      ...defaultSettings(),
      signal: "value" as const,
      folderSignals: { Work: "tag" as const, "Work/Archive": "modified" as const },
    };
    assert.deepEqual(resolveSignalSource("Work/Note.md", s), { value: "tag", source: "inherited", from: "Work" });
    assert.deepEqual(resolveSignalSource("Work/Archive/Old.md", s), {
      value: "modified",
      source: "inherited",
      from: "Work/Archive",
    });
    assert.deepEqual(resolveSignalSource("Workshop/Note.md", s), { value: "value", source: "default" });
  });

  test("fallback signal fires only when primary signal produces no match", () => {
    const s = {
      ...defaultSettings(),
      signal: "value" as const,
      fallbackSignal: "tag" as const,
    };
    const matchedPrimary = resolveSignal(
      { path: "A.md", file: { ctime: NOW, mtime: NOW, frontmatter: { status: "blocked" }, tags: ["review"] } },
      s,
      NOW,
    );
    assert.deepEqual(matchedPrimary.paint, { color: "red" });
    assert.equal(matchedPrimary.usedFallback, undefined);

    const usedFallback = resolveSignal(
      { path: "B.md", file: { ctime: NOW, mtime: NOW, tags: ["review"] } },
      s,
      NOW,
    );
    assert.deepEqual(usedFallback.paint, { color: "purple" });
    assert.equal(usedFallback.usedFallback, true);
  });

  test("normalizes, exports, and orphan-tracks folderSignals", () => {
    const s = { ...defaultSettings(), folderSignals: { Gone: "date" as const, Keep: "tag" as const } };
    assert.deepEqual(normalizeSettings({ folderSignals: { A: "tag", B: "nope" } }).folderSignals, { A: "tag" });

    const parsed = parseExport(serializeSettings(s, true));
    assert.ok(parsed.ok);
    const merged = applyImport(defaultSettings(), parsed.data, "merge");
    assert.deepEqual(merged.folderSignals, s.folderSignals);

    const orphans = findOrphans(s, (p) => p === "Keep");
    assert.deepEqual(orphans.map((o) => [o.path, o.hasFolderSignal, o.folderSignal]), [["Gone", true, "date"]]);
    assert.deepEqual(relinkOrphan(s, "Gone", "Moved").folderSignals, { Keep: "tag", Moved: "date" });
    assert.deepEqual(pruneOrphans(s, ["Gone"]).folderSignals, { Keep: "tag" });
  });
});
