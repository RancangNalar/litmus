// Draws sample rows with the real rowStyle and Painter, in a light and a dark theme.
import { defaultSettings } from "../../src/data.ts";
import { Painter } from "../../src/explorer.ts";
import { rowStyle } from "../../src/resolve.ts";

const note = (name, base, status) => ({ name, base, status });
const folder = (name, base) => ({ name, base, folder: true });

const ONE = [folder("Studio", "blue"), folder("Sketches", "purple"), note("Invoice", null, "done"), note("Launch", null, "blocked")];
const TWO = [
  note("Roadmap", "blue", "done"),
  note("Pitch", "purple", "blocked"),
  note("Budget", "orange", "in-progress"),
  note("Poster", "cyan", "done"),
];
const ICONS = [folder("Tasks", "blue"), note("Meeting", "purple", "blocked"), note("Ideas", "orange", "in-progress"), note("Readme", "cyan", "done")];

const FILLS = [
  ["Background", "background"],
  ["Stripe", "bottom"],
  ["Text", "text"],
];

function el(parent, cls, text) {
  const out = parent.appendChild(document.createElement("div"));
  out.className = cls;
  if (text) out.textContent = text;
  return out;
}

/** One small explorer pane. */
function pane(parent, rows, over) {
  const view = el(el(parent, "leaf"), "view");
  const painter = new Painter(view);
  for (const item of rows) {
    const kind = item.folder ? "folder" : "file";
    const row = el(view, `nav-${kind}-title`);
    el(row, `nav-${kind}-title-content`, item.name);
    const path = item.folder ? item.name : `${item.name}.md`;
    const settings = {
      ...defaultSettings(),
      signal: "value",
      tint: 30,
      base: item.base ? { [path]: item.base } : {},
      ...over,
    };
    if (over.noBase) settings.base = {};
    const file = item.folder ? undefined : { ctime: 0, mtime: 0, frontmatter: { status: item.status } };
    painter.paint(row, rowStyle({ path, file }, settings, 0));
  }
  painter.done();
}

/** Fill across, strength down. */
function looks(parent, title, rows, singleColor) {
  el(parent, "heading", title);
  const grid = el(parent, "grid strengths");
  el(grid, "label");
  for (const [name] of FILLS) el(grid, "label column", name);
  for (const strength of ["soft", "bold"]) {
    el(grid, "label side", strength === "soft" ? "Soft" : "Bold");
    for (const [, fill] of FILLS) pane(grid, rows, { fill, strength, singleColor });
  }
}

const halves = el(document.body, "halves");
for (const theme of ["light", "dark"]) {
  const half = el(halves, `half theme-${theme}`);
  el(half, "theme-name", theme === "light" ? "Light theme" : "Dark theme");
  looks(half, "One color, solid", ONE, "solid");
  looks(half, "One color, fade", ONE, "fade");
  looks(half, "Two colors (gradient)", TWO, "fade");

  el(half, "heading", "Icons are optional and separate from color");
  const grid = el(half, "grid icons");
  for (const name of ["Icons only", "Color only", "Icons and color"]) el(grid, "label column", name);
  pane(grid, ICONS, { autoIcons: true, signal: "none", noBase: true });
  pane(grid, ICONS, {});
  pane(grid, ICONS, { autoIcons: true });
}
