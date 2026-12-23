// Renders docs/images/looks.png from the real drawing code.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { bundle } from "./lib/bundle.mjs";
import { inline, withPage } from "./lib/browser.mjs";

const WIDTH = 960;
const LAYOUT = `
.halves { display: grid; grid-template-columns: 1fr 1fr; }
.half { padding: 12px 14px 16px; }
.theme-name { font-size: 12px; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.06em; }
.heading { margin: 16px 0 6px; font-size: 16px; font-weight: 600; }
.grid { display: grid; gap: 6px 8px; }
.strengths { grid-template-columns: 30px repeat(3, minmax(0, 1fr)); }
.icons { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.label { font-size: 12px; color: var(--text-muted); }
.column { padding-left: 6px; }
.side { align-self: center; }
.view { padding: 4px; border: 1px solid var(--background-modifier-border); border-radius: 6px; }
.view > :last-child { margin-bottom: 0; }
`;

const root = new URL("..", import.meta.url);
const [script, theme, styles] = await Promise.all([
  bundle(new URL("./gallery/page.js", import.meta.url)),
  readFile(new URL("scripts/lib/obsidian.css", root), "utf8"),
  readFile(new URL("styles.css", root), "utf8"),
]);
const html = `<!doctype html><meta charset="utf-8"><style>${theme}${styles}${LAYOUT}</style><body>${inline(script)}</body>`;
const png = await withPage(html, ({ screenshot }) => screenshot(WIDTH));

await mkdir(new URL("docs/images/", root), { recursive: true });
await writeFile(new URL("docs/images/looks.png", root), png);
console.log(`docs/images/looks.png (${(png.length / 1024).toFixed(0)} KB)`);
