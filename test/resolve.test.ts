import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { OFF, defaultSettings, isColor, normalizeSettings, trimBadge } from "../src/data.ts";
import type { Settings } from "../src/data.ts";
import { deleteChoices, moveFile, renameChoices } from "../src/paths.ts";
import { cssColor, parseDate, resolveBase, resolveRow, resolveSignal, rowStyle } from "../src/resolve.ts";

const DAY = 86_400_000;
/** Local noon, 23 December 2026. */
const NOW = new Date(2026, 11, 23, 12).getTime();

const settings = (over: Partial<Settings> = {}): Settings => ({ ...defaultSettings(), ...over });
const note = (frontmatter?: Record<string, unknown>, time = NOW) => ({
  path: "a.md",
  file: { ctime: time, mtime: time, frontmatter },
});

describe("base", () => {
  test("own choice beats an ancestor", () => {
    assert.deepEqual(resolveBase("A/b.md", { A: "red", "A/b.md": "blue" }), { color: "blue", source: "own" });
  });
  test("nearest coloured ancestor wins", () => {
    assert.deepEqual(resolveBase("A/B/C/d.md", { A: "red", "A/B": "#112233" }), {
      color: "#112233",
      source: "inherited",
      from: "A/B",
    });
  });
  test("no choice anywhere", () => {
    assert.deepEqual(resolveBase("A/b.md", {}), { color: null, source: "none" });
    assert.deepEqual(resolveBase("b.md", { A: "red" }), { color: null, source: "none" });
  });
  test("off applies to the row itself", () => {
    assert.deepEqual(resolveBase("A/b.md", { A: "red", "A/b.md": OFF }), { color: null, source: "off", from: "A/b.md" });
  });
  test("off stops inheritance for descendants", () => {
    assert.deepEqual(resolveBase("A/B/c.md", { A: "red", "A/B": OFF }), { color: null, source: "off", from: "A/B" });
  });
  test("a choice below an off folder still works and is inherited", () => {
    const choices = { A: OFF, "A/B": "green" };
    assert.equal(resolveBase("A/B", choices).color, "green");
    assert.equal(resolveBase("A/B/c.md", choices).color, "green");
  });
  test("a sibling with a shared prefix does not inherit", () => {
    assert.equal(resolveBase("Workshop/a.md", { Work: "red" }).color, null);
  });
  test("names of object members are not choices", () => {
    assert.equal(resolveBase("constructor/toString", {}).source, "none");
  });
  test("an invalid stored color is skipped", () => {
    assert.equal(resolveBase("A/b.md", { A: "red", "A/b.md": "url(x)" }).color, "red");
  });
});

describe("signal basics", () => {
  test("none reads nothing", () => {
    const r = resolveSignal(note(), settings({ signal: "none" }), NOW);
    assert.equal(r.paint, null);
    assert.deepEqual(r.reason, { type: "none" });
  });
  test("folders get no signal", () => {
    for (const signal of ["modified", "created", "date", "value"] as const) {
      assert.deepEqual(resolveSignal({ path: "A" }, settings({ signal }), NOW).reason, { type: "folder" });
    }
  });
});

describe("age", () => {
  const at = (days: number) => resolveSignal(note(undefined, NOW - days * DAY), settings(), NOW).paint;
  test("blends from fresh to stale over the days", () => {
    assert.deepEqual(at(0), { color: "green", to: "#888888", mix: 0 });
    assert.deepEqual(at(15), { color: "green", to: "#888888", mix: 0.5 });
    assert.deepEqual(at(30), { color: "green", to: "#888888", mix: 1 });
  });
  test("clamps beyond the range and in the future", () => {
    assert.deepEqual(at(400), { color: "green", to: "#888888", mix: 1 });
    assert.deepEqual(at(-5), { color: "green", to: "#888888", mix: 0 });
  });
  test("modified and created read their own time", () => {
    const row = { path: "a.md", file: { ctime: NOW - 30 * DAY, mtime: NOW } };
    const mix = (signal: "modified" | "created") => {
      const { reason } = resolveSignal(row, settings({ signal }), NOW);
      return "mix" in reason ? reason.mix : -1;
    };
    assert.equal(mix("modified"), 0);
    assert.equal(mix("created"), 1);
  });
});

describe("date property", () => {
  const run = (due: unknown, now = NOW) => resolveSignal(note({ due }), settings({ signal: "date" }), now);
  const state = (due: unknown, now = NOW) => {
    const { reason } = run(due, now);
    return "state" in reason ? reason.state : "";
  };
  test("overdue, today, window edge and later", () => {
    assert.equal(state("2026-12-22"), "overdue");
    assert.deepEqual(run("2026-12-22").paint, { color: "red" });
    assert.equal(state("2026-12-23"), "soon");
    assert.equal(state("2026-12-30"), "soon");
    assert.deepEqual(run("2026-12-30").paint, { color: "orange" });
    assert.equal(state("2026-12-31"), "later");
    assert.equal(run("2026-12-31").paint, null);
  });
  test("date only values are local calendar dates at any hour", () => {
    for (const hour of [0, 23]) {
      const now = new Date(2026, 11, 23, hour, 59).getTime();
      assert.equal(state("2026-12-23", now), "soon");
      assert.equal(state("2026-12-22", now), "overdue");
    }
    assert.equal(parseDate("2026-12-23")?.getDate(), 23);
  });
  test("accepts date and time values", () => {
    assert.equal(state("2026-12-23T00:01"), "soon");
    assert.equal(state("2026-12-22 23:59:59"), "overdue");
    assert.equal(parseDate("2026-12-23T12:00:00Z")?.getTime(), Date.UTC(2026, 11, 23, 12));
  });
  test("a window of zero days still includes today", () => {
    const s = settings({ signal: "date", soonDays: 0 });
    assert.deepEqual(resolveSignal(note({ due: "2026-12-23" }), s, NOW).paint, { color: "orange" });
    assert.equal(resolveSignal(note({ due: "2026-12-24" }), s, NOW).paint, null);
  });
  test("missing values never match", () => {
    for (const due of [undefined, null, ""]) assert.equal(state(due), "missing");
    assert.deepEqual(resolveSignal(note(), settings({ signal: "date" }), NOW).paint, null);
  });
  test("invalid values never match", () => {
    for (const due of ["soon", "2026-02-30", "2026-13-01", "23/12/2026", "2026-12-23x", 2026, true, ["2026-01-01"], {}]) {
      assert.equal(state(due), "invalid", String(due));
      assert.equal(run(due).paint, null);
    }
  });
  test("leap day", () => {
    assert.ok(parseDate("2028-02-29"));
    assert.equal(parseDate("2027-02-29"), null);
  });
  test("property names ignore case", () => {
    const r = resolveSignal(note({ Due: "2026-01-01" }), settings({ signal: "date" }), NOW);
    assert.deepEqual(r.paint, { color: "red" });
  });
  test("an empty property name matches nothing", () => {
    const r = resolveSignal(note({ "": "2026-01-01" }), settings({ signal: "date", dateProperty: "" }), NOW);
    assert.equal(r.paint, null);
  });
});

describe("value property", () => {
  const s = settings({ signal: "value" });
  const run = (status: unknown, over = s) => resolveSignal(note({ status }), over, NOW);
  test("ignores case and surrounding spaces, and carries the badge", () => {
    const r = run("  BLOCKED ");
    assert.deepEqual(r.paint, { color: "red" });
    assert.equal(r.badge, "!");
    assert.deepEqual(r.reason, { type: "value", property: "status", state: "match", value: "blocked" });
  });
  test("a list matches if any item matches, in value list order", () => {
    assert.deepEqual(run(["idea", "done"]).paint, { color: "green" });
    assert.deepEqual(run(["done", "blocked"]).paint, { color: "red" });
  });
  test("numbers and booleans match their text", () => {
    const over = settings({
      signal: "value",
      values: [
        { value: "2", color: "blue", badge: "", icon: "" },
        { value: "false", color: "pink", badge: "", icon: "" },
      ],
    });
    assert.deepEqual(run(2, over).paint, { color: "blue" });
    assert.deepEqual(run(false, over).paint, { color: "pink" });
  });
  test("missing and unusable values never match, even an empty entry", () => {
    const over = settings({ signal: "value", values: [{ value: " ", color: "red", badge: "", icon: "" }] });
    for (const v of [undefined, null, "", "  ", [], [null], {}]) {
      assert.equal(run(v, over).paint, null);
      assert.equal(run(v, over).badge, "");
    }
  });
  test("unknown value", () => {
    assert.deepEqual(run("someday").reason, { type: "value", property: "status", state: "nomatch" });
  });
  test("badge is cut to 3 characters without splitting emoji", () => {
    assert.equal(trimBadge("abcd"), "abc");
    assert.equal(trimBadge("🔥🔥🔥🔥"), "🔥🔥🔥");
  });
});

describe("drawing", () => {
  test("css colors", () => {
    assert.equal(cssColor({ color: "cyan" }), "var(--color-cyan)");
    assert.equal(cssColor({ color: "#ABCDEF" }), "#ABCDEF");
    assert.equal(cssColor({ color: "green", to: "#888888", mix: 0 }), "var(--color-green)");
    assert.equal(cssColor({ color: "green", to: "#888888", mix: 1 }), "#888888");
    assert.equal(cssColor({ color: "green", to: "#888888", mix: 0.25 }), "color-mix(in srgb, var(--color-green) 75%, #888888)");
  });
  test("never emits an unvalidated color", () => {
    assert.equal(cssColor({ color: "red;x" }), null);
    assert.equal(cssColor(null), null);
    assert.equal(isColor("#fff"), false);
    assert.equal(isColor("gray"), false);
  });
  test("both ends, one end, or untouched", () => {
    const s = settings({ signal: "value", base: { "a.md": "blue" } });
    assert.deepEqual(rowStyle(note({ status: "done" }), s, NOW), {
      left: "var(--color-blue)",
      right: "var(--color-green)",
      badge: "",
      tint: 25,
      fill: "background",
      strength: "soft",
      icon: null,
      iconColor: null,
      railColor: null,
    });
    assert.equal(rowStyle(note(), s, NOW)?.right, null);
    assert.equal(rowStyle(note({ status: "done" }), { ...s, base: {} }, NOW)?.left, null);
    assert.equal(rowStyle(note(), { ...s, base: {} }, NOW), null);
  });
  test("explanation names both ends", () => {
    const row = { ...note({ status: "done" }), path: "A/a.md" };
    const r = resolveRow(row, settings({ signal: "value", base: { A: "blue" } }), NOW);
    assert.equal(r.base.source, "inherited");
    assert.equal(r.signal.reason.type, "value");
  });
});

describe("rename and delete", () => {
  const choices = { Work: "red", "Work/a.md": "blue", "Work/Sub/b.md": OFF, Workshop: "green", "Workshop/c.md": "pink" };
  test("renaming a folder moves its descendants only", () => {
    assert.deepEqual(renameChoices(choices, "Work", "Archive/Job"), {
      "Archive/Job": "red",
      "Archive/Job/a.md": "blue",
      "Archive/Job/Sub/b.md": OFF,
      Workshop: "green",
      "Workshop/c.md": "pink",
    });
  });
  test("moving one file", () => {
    assert.deepEqual(renameChoices({ "A/x.md": "red" }, "A/x.md", "x.md"), { "x.md": "red" });
  });
  test("the moved choice overwrites a stale one", () => {
    assert.deepEqual(renameChoices({ a: "red", b: "blue" }, "a", "b"), { b: "red" });
  });
  test("repeated child events after a folder rename change nothing", () => {
    const moved = renameChoices(choices, "Work", "Job");
    assert.equal(renameChoices(moved, "Work/a.md", "Job/a.md"), moved);
  });
  test("deleting a folder removes its descendants only", () => {
    assert.deepEqual(deleteChoices(choices, "Work"), { Workshop: "green", "Workshop/c.md": "pink" });
  });
  test("nothing to change returns the same object", () => {
    assert.equal(deleteChoices(choices, "Wor"), choices);
    assert.equal(renameChoices(choices, "Wor", "x"), choices);
  });
  test("one file moves or goes in place", () => {
    const own: Record<string, string> = { "a.md": "red", "b.md": "blue" };
    assert.equal(moveFile(own, "a.md", "b.md"), true);
    assert.deepEqual(own, { "b.md": "red" });
    assert.equal(moveFile(own, "a.md", null), false);
    assert.equal(moveFile(own, "toString", null), false);
    assert.equal(moveFile(own, "b.md", "__proto__"), true);
    assert.deepEqual(Object.keys(own), ["__proto__"]);
    assert.equal(Object.getPrototypeOf(own), Object.prototype);
    assert.equal(moveFile(own, "__proto__", null), true);
    assert.deepEqual(own, {});
  });
  test("the input is not mutated", () => {
    const before = { ...choices };
    renameChoices(choices, "Work", "x");
    deleteChoices(choices, "Work");
    assert.deepEqual(choices, before);
  });
});

describe("settings", () => {
  test("defaults are never shared", () => {
    const a = defaultSettings();
    a.base.x = "red";
    a.values[0].badge = "?";
    assert.deepEqual(defaultSettings().base, {});
    assert.equal(defaultSettings().values[0].badge, "!");
  });
  test("non objects give the defaults", () => {
    for (const data of [null, undefined, 3, "x", []]) assert.deepEqual(normalizeSettings(data), defaultSettings());
  });
  test("invalid fields fall back one by one", () => {
    const s = normalizeSettings({
      base: { a: "red", b: "off", c: "javascript:", d: 4 },
      signal: "weather",
      freshColor: "#000000",
      staleColor: "nope",
      ageDays: 0,
      soonDays: "7",
      tint: 500,
      values: [null, { value: 1, color: "zz", badge: "long" }],
    });
    assert.deepEqual(s.base, { a: "red", b: "off" });
    assert.equal(s.signal, "modified");
    assert.equal(s.freshColor, "#000000");
    assert.equal(s.staleColor, "#888888");
    assert.equal(s.ageDays, 1);
    assert.equal(s.soonDays, 7);
    assert.equal(s.tint, 60);
    assert.deepEqual(s.values, [{ value: "", color: "blue", badge: "lon", icon: "" }]);
  });
  test("an emptied value list stays empty", () => {
    assert.deepEqual(normalizeSettings({ values: [] }).values, []);
  });
});
