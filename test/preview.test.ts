import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { defaultSettings } from "../src/data.ts";
import type { Settings } from "../src/data.ts";
import { previewValueChanges, valuesEqual } from "../src/preview.ts";
import type { Row } from "../src/resolve.ts";

const NOW = Date.UTC(2026, 11, 27);

function baseSettings(overrides: Partial<Settings> = {}): Settings {
  return {
    ...defaultSettings(),
    signal: "value",
    base: { Studio: "blue" },
    ...overrides,
  };
}

function note(path: string, frontmatter?: Record<string, unknown>): Row {
  return { path, file: { ctime: NOW, mtime: NOW, frontmatter } };
}

describe("preview value changes", () => {
  test("classifies added, changed, and removed notes and ignores unchanged ones", () => {
    const before = baseSettings();
    const after = baseSettings({
      values: [
        { value: "blocked", color: "orange", badge: "!!", icon: "" },
        { value: "review", color: "purple", badge: "R", icon: "" },
        { value: "in-progress", color: "yellow", badge: "", icon: "" },
      ],
    });
    const rows: Row[] = [
      { path: "Studio" },
      note("Studio/Blocked.md", { status: "blocked" }),
      note("Studio/Review.md", { status: "review" }),
      note("Studio/Done.md", { status: "done" }),
      note("Studio/Active.md", { status: "in-progress" }),
    ];

    const result = previewValueChanges(rows, before, after, NOW);
    assert.equal(result.total, 3);
    assert.equal(result.added, 1);
    assert.equal(result.updated, 1);
    assert.equal(result.removed, 1);
    assert.deepEqual(
      result.changed.map((c) => [c.path, c.kind]),
      [
        ["Studio/Blocked.md", "changed"],
        ["Studio/Done.md", "removed"],
        ["Studio/Review.md", "added"],
      ],
    );
  });

  test("detects reordering when a note has multiple matching list values", () => {
    const before = baseSettings();
    const after = baseSettings({
      values: [
        { value: "done", color: "green", badge: "", icon: "" },
        { value: "blocked", color: "red", badge: "!", icon: "" },
        { value: "in-progress", color: "yellow", badge: "", icon: "" },
      ],
    });
    const rows = [note("Personal/Task.md", { status: ["blocked", "done"] })];
    const result = previewValueChanges(rows, before, after, NOW);
    assert.equal(result.total, 1);
    assert.equal(result.changed[0].kind, "changed");
    assert.equal(result.changed[0].before?.right, "var(--color-red)");
    assert.equal(result.changed[0].after?.right, "var(--color-green)");
  });

  test("handles changing the valueProperty name", () => {
    const before = baseSettings({ valueProperty: "status" });
    const after = baseSettings({ valueProperty: "stage" });
    const rows = [
      note("A.md", { status: "blocked" }),
      note("B.md", { stage: "done" }),
    ];
    const result = previewValueChanges(rows, before, after, NOW);
    assert.equal(result.total, 2);
    assert.deepEqual(
      result.changed.map((c) => [c.path, c.kind]),
      [
        ["A.md", "removed"],
        ["B.md", "added"],
      ],
    );
  });

  test("detects changes in solid single-color mode", () => {
    const before = baseSettings({ singleColor: "solid", base: {} });
    const after = baseSettings({
      singleColor: "solid",
      base: {},
      values: [{ value: "blocked", color: "pink", badge: "!", icon: "" }],
    });
    const rows = [note("Solo.md", { status: "blocked" })];
    const result = previewValueChanges(rows, before, after, NOW);
    assert.equal(result.total, 1);
    assert.equal(result.changed[0].before?.left, "var(--color-red)");
    assert.equal(result.changed[0].after?.left, "var(--color-pink)");
  });

  test("valuesEqual compares trimmed property name and entries in order", () => {
    const a = [{ value: "blocked", color: "red", badge: "!", icon: "" }];
    const b = [{ value: "blocked", color: "red", badge: "!", icon: "" }];
    assert.equal(valuesEqual("status", a, " status ", b), true);
    assert.equal(valuesEqual("status", a, "stage", b), false);
    assert.equal(
      valuesEqual("status", a, "status", [{ value: "blocked", color: "orange", badge: "!", icon: "" }]),
      false,
    );
    assert.equal(valuesEqual("status", a, "status", []), false);
  });
});
