// Times the real plugin (main.ts, Explorer, Painter) against a fake app and real row DOM.
import LitmusPlugin from "../../src/main.ts";
import { TFile, TFolder } from "obsidian";
import { defaultSettings } from "../../src/data.ts";
import { renameChoices } from "../../src/paths.ts";

const DAY = 86_400_000;
const WARMUP = 5;
const REPEATS = 40;
const realFrame = window.requestAnimationFrame.bind(window);
const realCancel = window.cancelAnimationFrame.bind(window);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const tick = () => Promise.resolve();

// Frames are queued and run by hand, so that exactly the paint is timed.
let frames = [];
function fakeFrames() {
  frames = [];
  window.requestAnimationFrame = (cb) => frames.push(cb);
  window.cancelAnimationFrame = (id) => (frames[id - 1] = null);
}
function flush() {
  const queued = frames;
  frames = [];
  for (const cb of queued) cb?.(0);
  return queued.length;
}

function makeFile(path, i, frontmatter, folder = false) {
  const file = new (folder ? TFolder : TFile)();
  const time = Date.now() - (i % 100) * 0.3 * DAY;
  return Object.assign(file, {
    path,
    name: path.slice(path.lastIndexOf("/") + 1),
    parent: {},
    stat: { ctime: time, mtime: time },
    frontmatter,
  });
}

const STATUS = ["blocked", "in-progress", "done"];
const WORDS = ["Plan", "Meeting", "Ideas", "Readme", "Notes", "Review"];

/** 100 mounted rows (10 folders of 9 notes), plus unmounted notes up to `notes`. */
function makeVault(notes) {
  const files = new Map();
  const add = (file) => files.set(file.path, file);
  const folders = [];
  for (let f = 0; f < 10; f++) {
    const folder = `Area ${f}`;
    add(makeFile(folder, f, undefined, true));
    const children = [];
    for (let n = 0; n < 9; n++) {
      const path = `${folder}/${WORDS[n % WORDS.length]} ${n}.md`;
      add(makeFile(path, f * 9 + n, { status: STATUS[n % 3] }));
      children.push(path);
    }
    folders.push({ folder, children });
  }
  for (let i = 90; i < notes; i++) add(makeFile(`Archive/${i % 200}/Note ${i}.md`, i, { status: STATUS[i % 3] }));
  return { files, folders };
}

/** Choices on the mounted folders, and `count` minus 10 more elsewhere in the vault. */
function storedChoices(folders, count) {
  const colors = ["red", "blue", "green", "purple", "orange"];
  const base = {};
  folders.forEach(({ folder }, i) => (base[folder] = colors[i % colors.length]));
  const appearance = {};
  for (let i = 0; i < count - 10; i++) base[`Archive/${i % 200}/Note ${i + 90}.md`] = colors[i % colors.length];
  for (let i = 0; i < count; i++) appearance[`Archive/${i % 200}/Note ${i + 90}.md`] = { fill: "top" };
  return { base, appearance };
}

const row = (kind, path) => {
  const name = path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/, "");
  return `<div class="nav-${kind}-title" data-path="${path}"><div class="nav-${kind}-title-content">${name}</div></div>`;
};
const tree = (folders) =>
  folders
    .map(
      ({ folder, children }) =>
        `<div class="nav-folder">${row("folder", folder)}<div class="nav-folder-children">${children
          .map((path) => `<div class="nav-file">${row("file", path)}</div>`)
          .join("")}</div></div>`,
    )
    .join("");

async function start(data, vault) {
  document.body.innerHTML = `<div class="theme-dark" style="width:300px"><div class="leaf"><div class="view"></div></div></div>`;
  const view = document.querySelector(".view");
  view.innerHTML = tree(vault.folders);
  const handlers = {};
  const on = (name, run) => (handlers[name] = run);
  const app = {
    vault: {
      on,
      getAbstractFileByPath: (path) => vault.files.get(path) ?? null,
      getFiles: () => [...vault.files.values()].filter((f) => f instanceof TFile),
    },
    metadataCache: {
      on: (name, run) => (handlers[`meta-${name}`] = run),
      getFileCache: (file) => ({ frontmatter: file.frontmatter }),
    },
    workspace: {
      on,
      onLayoutReady: (run) => run(),
      getLeavesOfType: () => [{ view: { containerEl: view } }],
      iterateAllLeaves: () => {},
      getActiveFile: () => null,
    },
  };
  const plugin = new LitmusPlugin(app, data);
  await plugin.onload();
  return { plugin, handlers, view };
}

/** Includes the style and layout work the paint causes. Raster and compositing are not included. */
function timed(work) {
  const root = document.querySelector(".leaf");
  void root.offsetHeight;
  const from = performance.now();
  work();
  void root.offsetHeight;
  void getComputedStyle(root.querySelector("[data-path]:last-child") ?? root).color;
  return performance.now() - from;
}

function stats(times) {
  const sorted = [...times].sort((a, b) => a - b);
  const at = (q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  return { median: at(0.5), p95: at(0.95) };
}

async function repeat(once, repeats = REPEATS, warmup = WARMUP) {
  const times = [];
  for (let i = 0; i < warmup + repeats; i++) {
    const t = await once(i);
    if (i >= warmup) times.push(t);
  }
  return stats(times);
}

const LOOKS = {
  "soft background": {},
  "bold background": { strength: "bold" },
  text: { fill: "text" },
  "bold + badges + icons": { strength: "bold", signal: "value", autoIcons: true },
};

async function painting(results, label, notes, choices) {
  const vault = makeVault(notes);
  const stored = storedChoices(vault.folders, choices);
  for (const [look, over] of Object.entries(LOOKS)) {
    fakeFrames();
    const { plugin, handlers, view } = await start({ ...defaultSettings(), ...stored, ...over }, vault);
    flush();
    const add = (name, value) => results.push({ group: label, name: `${look}: ${name}`, ...value });

    add(
      "first paint",
      await repeat(async () => {
        view.innerHTML = tree(vault.folders);
        await tick();
        // Forget cached theme colors, so that a first paint is a cold one.
        handlers["css-change"]();
        const t = timed(flush);
        await tick();
        flush();
        return t;
      }),
    );
    add(
      "unchanged repaint",
      await repeat(async () => {
        plugin.explorer.refreshAll();
        return timed(flush);
      }),
    );
    const file = vault.files.get("Area 4/Plan 0.md");
    add("one note refresh", await repeat(async () => timed(() => handlers["meta-changed"](file))));
    plugin.unload();
  }
}

/** Obsidian fires one event for a folder and one for each thing inside it. */
async function bulk(results, kind, order) {
  const notes = Array.from({ length: 999 }, (_, i) => `Big/Note ${i}.md`);
  const base = Object.fromEntries(["Big", ...notes].map((path) => [path, "blue"]));
  const appearance = Object.fromEntries(["Big", ...notes].map((path) => [path, { fill: "top" }]));
  const events = order === "folder first" ? ["Big", ...notes] : [...notes, "Big"];
  const vault = makeVault(100);
  let saves = 0;
  let written = 0;
  const value = await repeat(
    async () => {
      fakeFrames();
      const { plugin, handlers } = await start({ ...defaultSettings(), base, appearance }, vault);
      flush();
      // As in Obsidian, each event carries the file or folder itself.
      const item = (path, from) => Object.assign(new (from === "Big" ? TFolder : TFile)(), { path });
      const run =
        kind === "rename"
          ? (p) => handlers.rename(item(`Moved${p.slice(3)}`, p), p)
          : (p) => handlers.delete(item(p, p));
      const from = performance.now();
      for (const path of events) run(path);
      let t = performance.now() - from;
      // Unloading right away must still leave the final state on disk.
      const flushFrom = performance.now();
      plugin.unload();
      t += performance.now() - flushFrom;
      await sleep(0);
      const last = JSON.parse(plugin.saved);
      const left = Object.keys(last.base);
      const ok = kind === "rename" ? left.length === 1000 && left.every((p) => p.startsWith("Moved")) : left.length === 0;
      if (!ok) throw new Error(`${kind} ${order}: the last save does not hold the final state`);
      saves = plugin.saves;
      written = plugin.savedBytes;
      return t;
    },
    3,
    0,
  );
  results.push({ group: "bulk", name: `folder ${kind}, 1000 events, ${order}`, ...value, saves, megabytes: written / 1e6 });
}

async function idle() {
  let requests = 0;
  window.requestAnimationFrame = (cb) => (requests++, realFrame(cb));
  window.cancelAnimationFrame = realCancel;
  const vault = makeVault(100);
  const { plugin } = await start({ ...defaultSettings(), strength: "bold", signal: "value", autoIcons: true }, vault);
  await sleep(300);
  const settling = requests;
  const icons = document.querySelectorAll(".litmus-icon").length;
  await sleep(1000);
  plugin.unload();
  return { icons, settling, idle: requests - settling };
}

function pure() {
  const choices = Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`Big/Note ${i}.md`, "blue"]));
  return repeat(async () => {
    const from = performance.now();
    for (let i = 0; i < 100; i++) renameChoices(choices, "Other", "Elsewhere");
    return (performance.now() - from) / 100;
  });
}

/** One section at a time, so that the runner can report as it goes. */
const run = async (work) => {
  const results = [];
  await work(results);
  return results;
};

window.sections = [
  () => run((r) => painting(r, "100 notes, 10 choices", 100, 10)),
  () => run((r) => painting(r, "10,000 notes, 1,000 choices", 10_000, 1000)),
  ...["rename", "delete"].flatMap((kind) =>
    ["folder first", "children first"].map((order) => () => run((r) => bulk(r, kind, order))),
  ),
  () => run(async (r) => r.push({ group: "bulk", name: "pure renameChoices, 1000 choices, no match", ...(await pure()) })),
];
window.idle = idle;
