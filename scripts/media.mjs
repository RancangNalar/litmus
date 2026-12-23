// Renders the README and store media from the plugin's own drawing code. These are illustrations, not screenshots.
//
//   npm run media                       everything
//   npm run media -- hero               one of: hero menu menu-light themes overview icons why preview
//   npm run media -- check              only the hover check, on every GIF frame
//
// settings.png and store/05-settings.png are real Obsidian screenshots, taken by hand.
// GIFs need ffmpeg on PATH. The video and store screenshots come from a separate project.
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "./lib/bundle.mjs";
import { inline, withPage } from "./lib/browser.mjs";

const STILLS = ["themes", "overview", "icons", "why"];
const GIFS = ["hero", "menu", "menu-light"];
const ITEMS = [...GIFS, ...STILLS, "preview", "check"];

const root = new URL("..", import.meta.url);
const path = (relative) => fileURLToPath(new URL(relative, root));
const images = path("docs/images/");
const promoDir = path("Scratch/promo/");

const args = process.argv.slice(2);
const wanted = args[0] ? [args[0]] : ITEMS.filter((n) => n !== "check");
for (const name of wanted) if (!ITEMS.includes(name)) throw new Error(`Unknown item "${name}". Use one of: ${ITEMS.join(", ")}`);

function ffmpeg(list, tool = "ffmpeg") {
  const run = spawnSync(tool, list, { encoding: "utf8", maxBuffer: 1 << 26 });
  if (run.error?.code === "ENOENT") throw new Error(`${tool} was not found. Install ffmpeg and put it on PATH, then run this again.`);
  if (run.status !== 0) throw new Error(`${tool} failed:\n${run.stderr?.slice(-2000)}`);
  return run;
}
const size = async (file) => `${((await stat(file)).size / 1024).toFixed(0)} KB`;

const [script, theme, styles, layout] = await Promise.all([
  bundle(new URL("./media/page.js", import.meta.url)),
  readFile(path("scripts/lib/obsidian.css"), "utf8"),
  readFile(path("styles.css"), "utf8"),
  readFile(path("scripts/media/page.css"), "utf8"),
]);
const html = `<!doctype html><meta charset="utf-8"><style>${theme}${styles}${layout}</style><body>${inline(script)}</body>`;

const metrics = (send, width, height, scale) =>
  send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
const paint = "new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))";

/** Plays every frame of a GIF and fails if anything is highlighted away from the cursor. */
async function playFrames(name, fps, shoot) {
  return withPage(html, async ({ evaluate, send }) => {
    const info = await evaluate(`window.setup(${JSON.stringify(name)})`);
    await metrics(send, info.stage.w, info.stage.h, info.stage.scale);
    const count = Math.round(info.end * fps);
    let highlights = 0;
    let previous = null;
    const files = [];
    for (let i = 0; i < count; i++) {
      const same = await evaluate(`(() => { const s = window.frame(${i / fps}); const same = s === window.last; window.last = s; return same; })()`);
      const { errors, checked } = await evaluate("window.hoverErrors()");
      if (errors.length) throw new Error(`${name} at ${(i / fps).toFixed(2)} s: highlight without the cursor: ${errors.join(", ")}`);
      highlights += checked;
      if (shoot) previous = await shoot(i, same && previous !== null, previous, send, evaluate);
      files.push(previous);
    }
    console.log(`${name}: hover check passed, ${count} frames, ${highlights} highlights, all under the cursor`);
    return { files, info };
  });
}
const GIF_FPS = 12.5;

/** Renders the frames into `dir` and returns their file names; unchanged frames reuse the last file. */
const renderFrames = (dir, name) =>
  playFrames(name, GIF_FPS, async (i, same, previous, send, evaluate) => {
    if (same) return previous;
    await evaluate(paint);
    const { data } = await send("Page.captureScreenshot", { format: "png", optimizeForSpeed: true });
    const file = `f${String(i).padStart(5, "0")}.png`;
    await writeFile(join(dir, file), Buffer.from(data, "base64"));
    return file;
  });

/** An ffmpeg concat list that holds each distinct frame for as long as it shows. */
async function concatList(dir, files, fps) {
  const runs = [];
  for (const file of files) {
    if (runs.at(-1)?.file === file) runs.at(-1).count++;
    else runs.push({ file, count: 1 });
  }
  const text = runs.map((r) => `file '${r.file}'\nduration ${(r.count / fps).toFixed(6)}`).join("\n");
  const list = join(dir, "list.txt");
  await writeFile(list, `${text}\nfile '${runs.at(-1).file}'\n`);
  return list;
}

async function withTemp(run) {
  const dir = await mkdtemp(join(tmpdir(), "litmus-media-"));
  try {
    return await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 10 });
  }
}

async function gif(name) {
  ffmpeg(["-version"]);
  await withTemp(async (dir) => {
    const fps = GIF_FPS;
    const { files, info: { end } } = await renderFrames(dir, name);
    const out = join(images, `${name}.gif`);
    const filter = "split[a][b];[a]palettegen=max_colors=192:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle";
    ffmpeg(["-y", "-f", "concat", "-safe", "0", "-i", await concatList(dir, files, fps), "-vf", filter,
      "-fps_mode", "vfr", "-loop", "0", "-map_metadata", "-1", "-bitexact", out]);
    console.log(`docs/images/${name}.gif (${end} s, ${await size(out)})`);
  });
}

async function still(name) {
  await withPage(html, async ({ evaluate, screenshot }) => {
    const { width } = await evaluate(`window.still(${JSON.stringify(name)})`);
    const out = join(images, `${name}.png`);
    await writeFile(out, await screenshot(width));
    console.log(`docs/images/${name}.png (${await size(out)})`);
  });
}

async function preview() {
  const note = "Visuals are illustrations rendered with the plugin's drawing code, not Obsidian screenshots.";
  const figure = (media, name, what) => `<figure>${media}<figcaption><b>${name}</b>: ${what}</figcaption></figure>`;
  const image = (file, what, folder = "") => figure(`<img src="../../docs/images/${folder}${file}" alt="${what}">`, file, what);
  const video = (file, what) => figure(`<video controls preload="metadata" src="${file}"></video>`, file, what);
  const audio = (file, what) => figure(`<audio controls src="vo-v2/${file}"></audio>`, file, what);
  const icon = (file, what) => figure(`<img src="../icon/${file}" alt="${what}" width="160">`, file, what);
  const pair = (...figures) => `<div class="pair">${figures.join("")}</div>`;
  const sections = [
    ["Promo video", video("promo.mp4", "New version, cued to the narration. Subtitles: promo.srt.") +
      video("promo-v1.mp4", "Earlier draft, kept for comparison.")],
    ["Light and dark", image("themes.png", "Dark on the left, light on the right: background and text, soft and bold.") +
      image("hero.gif", "Blocked, moved, done: the same actions in both themes.") +
      pair(image("menu.gif", "Coloring a folder, dark."), image("menu-light.gif", "Coloring a folder, light."))],
    ["Store screenshots", ["01-hero", "02-looks", "03-folder-menu", "04-why", "05-settings"]
      .map((n) => image(`${n}.png`, "1200x800.", "store/")).join("")],
    ["Other README images", image("looks.png", "Every look.") + image("overview.png", "What each part of a row means.") +
      image("icons.png", "Automatic icons, off and on.") + image("why.png", "Why this color?") + image("settings.png", "The value list.")],
    ["Icon", pair(icon("A-folded-L.svg", "Chosen. Used on the end card."), icon("B-dipped-strip.svg", "Not chosen."),
      icon("C-split-row.svg", "Not chosen."), icon("D-reacting-row.svg", "Not chosen."))],
    ["Voice clips", Array.from({ length: 6 }, (_, i) => audio(`scene${i + 1}.mp3`, `Narration for scene ${i + 1}.`)).join("")],
  ];
  const body = sections.map(([title, list]) => `<h2>${title}</h2>${list}`).join("\n");
  await writeFile(join(promoDir, "preview.html"), `<!doctype html>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Litmus media preview</title>
<style>
body { max-width: 1100px; margin: 0 auto; padding: 24px 16px 60px; background: #fafafa; color: #222; font: 15px/1.5 system-ui, sans-serif; }
figure { margin: 0 0 28px; padding: 12px; border: 1px solid #ddd; border-radius: 8px; background: #fff; }
img, video { display: block; max-width: 100%; height: auto; margin: 0 auto; }
video, audio { width: 100%; }
figcaption { margin-top: 8px; }
.pair { display: flex; gap: 16px; }
.pair figure { flex: 1; min-width: 0; }
</style>
<h1>Litmus media preview</h1>
<p>${note}</p>
${body}
`);
  console.log("Scratch/promo/preview.html");
}

await mkdir(images, { recursive: true });
await mkdir(promoDir, { recursive: true });
const run = (name) =>
  name === "preview" ? preview()
    : name === "check" ? Promise.all(GIFS.map((gifName) => playFrames(gifName, GIF_FPS)))
    : STILLS.includes(name) ? still(name) : gif(name);
// Stills and GIFs are independent: at most three browsers at a time.
const queue = wanted.filter((n) => n !== "preview");
await Promise.all(Array.from({ length: 3 }, async () => {
  while (queue.length) await run(queue.shift());
}));
if (wanted.includes("preview")) await preview();
