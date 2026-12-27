import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { BLACK, READABLE, WHITE, contrast, over, readable, readablePair, textOn } from "../src/contrast.ts";
import { OFF, defaultSettings, normalizeSettings } from "../src/data.ts";
import type { Settings } from "../src/data.ts";
import { nameIcon, pickIcon } from "../src/icons.ts";
import { deleteChoices, indentOffset, renameChoices, setAppearance, setBase } from "../src/paths.ts";
import { effectiveTint, pathDepth, resolveAppearance, rowStyle } from "../src/resolve.ts";

const settings = (over: Partial<Settings> = {}): Settings => ({ ...defaultSettings(), ...over });

describe("appearance", () => {
  test("own beats ancestor beats default, per field", () => {
    const s = settings({ appearance: { A: { fill: "top", strength: "bold" }, "A/B/c.md": { fill: "text" } } });
    assert.deepEqual(resolveAppearance("A/B/c.md", s), {
      fill: { value: "text", source: "own" },
      strength: { value: "bold", source: "inherited", from: "A" },
    });
    assert.deepEqual(resolveAppearance("x.md", s), {
      fill: { value: "background", source: "default" },
      strength: { value: "soft", source: "default" },
    });
  });
  test("the nearest ancestor wins, and prefixes do not count", () => {
    const s = settings({ appearance: { Work: { fill: "top" }, "Work/Sub": { fill: "bottom" } } });
    assert.equal(resolveAppearance("Work/Sub/a.md", s).fill.value, "bottom");
    assert.equal(resolveAppearance("Workshop/a.md", s).fill.source, "default");
  });
  test("base off does not stop appearance inheritance", () => {
    const s = settings({ base: { "A/B": OFF }, appearance: { A: { strength: "bold" } } });
    assert.equal(resolveAppearance("A/B/c.md", s).strength.value, "bold");
  });
  test("set touches only the given fields and drops empty entries", () => {
    const start = { a: { fill: "top" as const, strength: "bold" as const } };
    assert.deepEqual(setAppearance(start, ["a", "b"], { strength: "soft" }), {
      a: { fill: "top", strength: "soft" },
      b: { strength: "soft" },
    });
    assert.deepEqual(setAppearance(start, ["a"], { fill: null, strength: null }), {});
    assert.deepEqual(setAppearance(start, ["a"], {}), start);
    assert.equal(start.a.strength, "bold");
  });
  test("rename and delete cover overrides", () => {
    const o = { Work: { fill: "top" as const }, "Work/a": { fill: "text" as const }, Workshop: { fill: "top" as const } };
    assert.deepEqual(Object.keys(renameChoices(o, "Work", "Job")).sort(), ["Job", "Job/a", "Workshop"]);
    assert.deepEqual(Object.keys(deleteChoices(o, "Work")), ["Workshop"]);
  });
  test("set base resets and stores any name as a plain key", () => {
    assert.deepEqual(setBase({ a: "red" }, ["a"], null), {});
    const out = setBase({}, ["__proto__"], "red");
    assert.deepEqual(Object.keys(out), ["__proto__"]);
    assert.equal(Object.getPrototypeOf(out), Object.prototype);
  });
  test("v0.1 data loads unchanged, with new defaults", () => {
    const v1 = {
      base: { Studio: "blue" },
      signal: "value",
      values: [{ value: "done", color: "green", badge: "" }],
      tint: 30,
    };
    const s = normalizeSettings(v1);
    assert.deepEqual(s.base, v1.base);
    assert.equal(s.signal, "value");
    assert.equal(s.tint, 30);
    assert.deepEqual(s.values, [{ ...v1.values[0], icon: "" }]);
    assert.deepEqual([s.appearance, s.fill, s.strength, s.autoIcons], [{}, "background", "soft", false]);
  });
  test("invalid overrides are dropped", () => {
    const s = normalizeSettings({ appearance: { a: { fill: "x", strength: "bold" }, b: 1, c: {} } });
    assert.deepEqual(s.appearance, { a: { strength: "bold" } });
  });
  test("indentOffset parses negative pixel margins and indentBand defaults on", () => {
    assert.equal(indentOffset("-17px"), 17);
    assert.equal(indentOffset("-34.5px"), 34.5);
    assert.equal(indentOffset("0px"), 0);
    assert.equal(indentOffset("12px"), 0);
    assert.equal(indentOffset(""), 0);
    assert.equal(indentOffset("", "-24px"), 24);
    assert.equal(indentOffset("-1em"), 0);
    assert.equal(defaultSettings().indentBand, true);
    assert.equal(normalizeSettings({ indentBand: false }).indentBand, false);
    assert.equal(normalizeSettings({ indentBand: "nope" }).indentBand, true);
  });
  test("pathDepth, effectiveTint, and folder railColor", () => {
    assert.equal(pathDepth("Root.md"), 0);
    assert.equal(pathDepth("A/B/C.md"), 2);
    assert.equal(effectiveTint(30, 2, false, 15), 30);
    assert.equal(effectiveTint(30, 0, true, 15), 30);
    assert.equal(effectiveTint(30, 1, true, 20), 24);
    assert.equal(effectiveTint(30, 10, true, 30), 5);
    assert.equal(defaultSettings().indentRails, true);
    assert.equal(defaultSettings().depthFade, false);
    const s = settings({ base: { Studio: "blue" }, depthFade: true, depthFadeStep: 20 });
    assert.equal(rowStyle({ path: "Studio" }, s, 0)?.railColor, "var(--color-blue)");
    assert.equal(rowStyle({ path: "Studio/Note.md", file: { ctime: 0, mtime: 0 } }, s, 0)?.railColor, null);
    assert.equal(rowStyle({ path: "Studio/Note.md", file: { ctime: 0, mtime: 0 } }, s, 0)?.tint, 20);
  });
  test("separate folder and file appearance defaults", () => {
    const s = settings({
      fill: "background",
      strength: "soft",
      folderFill: "bottom",
      folderStrength: "bold",
      appearance: { "Work/Sub": { fill: "top" } },
    });
    assert.deepEqual(resolveAppearance("Studio", s, true), {
      fill: { value: "bottom", source: "folder-default" },
      strength: { value: "bold", source: "folder-default" },
    });
    assert.deepEqual(resolveAppearance("Studio/Note.md", s, false), {
      fill: { value: "background", source: "default" },
      strength: { value: "soft", source: "default" },
    });
    assert.equal(resolveAppearance("Work/Sub", s, true).fill.value, "top");
    assert.equal(resolveAppearance("Work/Sub/Note.md", s, false).fill.value, "top");
    assert.equal(resolveAppearance("Work/Sub/Note.md", s, false).strength.value, "soft");
    assert.equal(normalizeSettings({}).folderFill, "same");
    assert.equal(normalizeSettings({ folderFill: "bad" }).folderFill, "same");
  });
});

describe("icons", () => {
  const all = () => true;
  test("whole words, case and simple plurals", () => {
    assert.equal(nameIcon("Tasks"), "list-checks");
    assert.equal(nameIcon("weekly REVIEW notes"), "eye");
    assert.equal(nameIcon("Inboxes"), "inbox");
    assert.equal(nameIcon("ideas_2"), "lightbulb");
    assert.equal(nameIcon("Multitasking"), null);
    assert.equal(nameIcon("Previews"), null);
  });
  test("leading date, after words", () => {
    assert.equal(nameIcon("2026-12-23 log"), "calendar");
    assert.equal(nameIcon("2026-12-23 meeting"), "users");
    assert.equal(nameIcon("log 2026-12-23"), null);
  });
  test("entry icon, then name, then type", () => {
    assert.equal(pickIcon("A/Tasks.md", false, "flag", all), "flag");
    assert.equal(pickIcon("A/Tasks.md", false, "", all), "list-checks");
    assert.equal(pickIcon("A/x.md", false, "", all), "file-text");
    assert.equal(pickIcon("A/x.PNG", false, "", all), "image");
    assert.equal(pickIcon("A/x.zip", false, "", all), "file");
    assert.equal(pickIcon("Meetings/v1.2", true, "", all), "folder");
    assert.equal(pickIcon("Ideas/x.md", false, "", all), "file-text");
  });
  test("unknown ids are skipped", () => {
    assert.equal(pickIcon("Tasks.md", false, "nope", (id) => id !== "nope"), "list-checks");
    assert.equal(pickIcon("a.md", false, "nope", () => false), null);
  });
  test("icons draw only when switched on, even without color", () => {
    const row = { path: "a.md", file: { ctime: 0, mtime: 0 } };
    assert.equal(rowStyle(row, settings({ signal: "none" }), 0), null);
    assert.equal(rowStyle(row, settings({ signal: "none", autoIcons: true }), 0)?.icon, "file-text");
  });
  test("the matching value entry supplies the icon", () => {
    const s = settings({
      signal: "value",
      autoIcons: true,
      values: [{ value: "done", color: "green", badge: "", icon: "check" }],
    });
    const row = { path: "Tasks.md", file: { ctime: 0, mtime: 0, frontmatter: { status: "done" } } };
    assert.equal(rowStyle(row, s, 0)?.icon, "check");
  });
});

describe("contrast", () => {
  const grey = (v: number) => ({ r: v, g: v, b: v, a: 1 });
  test("ratio", () => {
    assert.equal(Math.round(contrast(BLACK, WHITE)), 21);
    assert.equal(contrast(grey(80), grey(80)), 1);
  });
  test("black on light, white on dark", () => {
    assert.equal(textOn(WHITE, grey(200)), BLACK);
    assert.equal(textOn(BLACK, grey(50)), WHITE);
  });
  test("the worse end decides", () => {
    assert.equal(textOn(WHITE, grey(90)), BLACK);
    assert.equal(textOn(BLACK, grey(140)), WHITE);
  });
  test("compositing", () => {
    assert.deepEqual(over(WHITE, BLACK, 0.5), grey(128));
    assert.deepEqual(over({ r: 9, g: 9, b: 9, a: 0 }, grey(40)), grey(40));
  });
});

describe("readable text colors", () => {
  const hex = (css: string) => {
    const n = parseInt(css.slice(1), 16);
    return { r: n >> 16, g: (n >> 8) & 255, b: n & 255, a: 1 };
  };
  // Obsidian's default colors: red, orange, yellow, green, cyan, blue, purple, pink.
  const themes = {
    light: {
      background: "#f6f6f6",
      text: "#222222",
      colors: ["#e93147", "#ec7500", "#e0ac00", "#08b94e", "#00bfbc", "#086ddd", "#7852ee", "#d53984"],
    },
    dark: {
      background: "#262626",
      text: "#dadada",
      colors: ["#fb464c", "#e9973f", "#e0de71", "#44cf6e", "#53dfdd", "#027aff", "#a882ff", "#fa99cd"],
    },
  };
  for (const [theme, { background, text, colors }] of Object.entries(themes)) {
    for (const [strength, share] of [["bold", 1], ["soft", 0.65]] as const) {
      test(`${theme}, ${strength}: every pair reads along the whole gradient`, () => {
        const back = hex(background);
        const ends = colors.map((c) => over(hex(c), hex(text), share));
        for (const left of ends) {
          for (const right of ends) {
            const [from, to] = readablePair(left, right, hex(text), back);
            for (const at of [0, 0.25, 0.5, 0.75, 1]) {
              assert.ok(contrast(over(to, from, at), back) >= READABLE - 0.05);
            }
          }
        }
      });
    }
  }
  test("a color that already reads is not changed", () => {
    assert.deepEqual(readable(hex("#7852ee"), hex("#222222"), WHITE), hex("#7852ee"));
  });
  test("falls back to the theme's text color", () => {
    const [low, middle, high] = ["#787878", "#7d7d7d", "#828282"].map(hex);
    assert.deepEqual(readable(low, high, middle), high);
    assert.deepEqual(readablePair(low, low, high, middle), [high, high]);
  });
});
