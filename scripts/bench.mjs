import { readFile, stat } from "node:fs/promises";
import { bundle } from "./lib/bundle.mjs";
import { inline, withPage } from "./lib/browser.mjs";

const BUDGET_MS = 4;
const root = new URL("..", import.meta.url);
const [script, theme, styles] = await Promise.all([
  bundle(new URL("./bench/page.js", import.meta.url)),
  readFile(new URL("scripts/lib/obsidian.css", root), "utf8"),
  readFile(new URL("styles.css", root), "utf8"),
]);
const html = `<!doctype html><meta charset="utf-8"><style>${theme}${styles}</style><body>${inline(script)}</body>`;
const ms = (n) => n.toFixed(2).padStart(8);
let group = "";
function print(r) {
  if (r.group !== group) console.log(`\n${(group = r.group).padEnd(52)}  median      p95 (ms)`);
  const extra = r.saves === undefined ? "" : `  saves: ${r.saves}, ${r.megabytes.toFixed(1)} MB serialized`;
  console.log(`  ${r.name.padEnd(50)}${ms(r.median)} ${ms(r.p95)}${extra}`);
}

const { results, idle } = await withPage(html, async ({ evaluate }) => {
  const results = [];
  const count = await evaluate("window.sections.length");
  for (let i = 0; i < count; i++) {
    for (const r of await evaluate(`window.sections[${i}]()`)) {
      print(r);
      results.push(r);
    }
  }
  return { results, idle: await evaluate("window.idle()") };
});

console.log(`\nIdle: ${idle.icons} icons painted, ${idle.settling} frame(s) to settle, ${idle.idle} in the idle second after.`);
const size = await stat(new URL("main.js", root)).then((s) => s.size, () => 0);
console.log(size ? `main.js: ${(size / 1024).toFixed(1)} KB (${size} bytes)` : "main.js: not built (run npm run build)");

const heavy = results.filter((r) => r.name.startsWith("bold") && r.name.endsWith("unchanged repaint"));
const over = heavy.filter((r) => r.median >= BUDGET_MS);
console.log(`Budget (heaviest repaint under ${BUDGET_MS} ms): ${over.length ? "MISSED" : "met"}`);
console.log(
  "Not covered: paint and compositing, Obsidian's own DOM, themes and other plugins, metadata parsing, disk writes, mobile and slower machines.",
);
if (idle.idle > 0 || over.length) process.exitCode = 1;
