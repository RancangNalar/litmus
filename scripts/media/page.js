// A model of an Obsidian-like window. Explorer rows are drawn by the real Painter and rowStyle; menus, dialogs
// and settings by the real plugin code. Every frame is a pure function of time, so renders are repeatable.
import { Modal, TFile, TFolder, getIconIds, setIcon } from "obsidian";
import { defaultSettings } from "../../src/data.ts";
import { Painter } from "../../src/explorer.ts";
import LitmusPlugin from "../../src/main.ts";
import { WhyModal } from "../../src/modals.ts";
import { rowStyle } from "../../src/resolve.ts";
import { LitmusSettingTab } from "../../src/settings.ts";

const icons = new Set(getIconIds());
const knownIcon = (id) => icons.has(id) || icons.has(`lucide-${id}`);

function el(parent, tag, cls, text) {
  const out = parent.appendChild(document.createElement(tag));
  if (cls) out.className = cls;
  if (text !== undefined) out.textContent = text;
  return out;
}
const div = (parent, cls, text) => el(parent, "div", cls, text);
function glyph(parent, id, cls = "") {
  const out = el(parent, "span", cls);
  setIcon(out, id);
  return out;
}

const clamp = (v) => Math.min(1, Math.max(0, v));
const ease = (v) => v * v * (3 - 2 * v);
const lerp = (a, b, k) => a + (b - a) * k;

// ---------- Demo vault ----------

const FILES = {
  Studio: ["Brief", "Review notes", "Tasks"],
  Personal: ["Ideas", "Reading list", "Trip plan"],
};
const STATUS = { Brief: "done", "Review notes": "in-progress", Tasks: "in-progress", Ideas: "done", "Trip plan": "in-progress" };

function baseState() {
  return {
    bases: { Studio: "blue", Personal: "purple" },
    status: { ...STATUS },
    moved: false, // "Review notes" is in Personal
    fill: "background",
    strength: "soft",
    icons: false,
    colored: Infinity, // how many rows Litmus has drawn, from the top
    open: "Review notes",
    valueIcons: {},
    theme: "dark",
  };
}

function settingsFor(state) {
  const settings = defaultSettings();
  Object.assign(settings, {
    signal: "value",
    tint: 42,
    base: state.bases,
    fill: state.fill,
    strength: state.strength,
    autoIcons: state.icons,
  });
  for (const entry of settings.values) entry.icon = state.valueIcons[entry.value] ?? "";
  return settings;
}

const folderOf = (state, name) =>
  name === "Review notes" && state.moved ? "Personal" : FILES.Studio.includes(name) ? "Studio" : "Personal";
const pathOf = (state, name) => `${folderOf(state, name)}/${name}.md`;
const rowFor = (state, name) => ({
  path: pathOf(state, name),
  file: { ctime: 0, mtime: 0, frontmatter: state.status[name] ? { status: state.status[name] } : {} },
});

function explorer(parent, state) {
  const pane = div(parent, "explorer");
  const head = div(pane, "explorer-head");
  el(head, "span", "", "Files");
  el(head, "b", "", state.chip ?? "");
  const painter = new Painter(pane);
  const settings = settingsFor(state);
  let count = 0;
  const draw = (container, kind, path, name, row) => {
    const title = div(container, `nav-${kind}-title`);
    title.dataset.path = path;
    title.dataset.a = `row:${path}`;
    if (kind === "folder") glyph(title, "chevron-down", "chevron");
    div(title, `nav-${kind}-title-content`, name);
    if (count++ < state.colored) painter.paint(title, rowStyle(row, settings, 0, knownIcon));
    return title;
  };
  for (const folder of Object.keys(FILES)) {
    const title = draw(pane, "folder", folder, folder, { path: folder });
    const children = div(pane, "nav-folder-children");
    const names = Object.values(FILES)
      .flat()
      .filter((n) => folderOf(state, n) === folder)
      .sort((a, b) => a.localeCompare(b));
    for (const name of names) {
      // The open note is not highlighted in the list: without a cursor on it, that reads as a stray hover.
      draw(children, "file", pathOf(state, name), name, rowFor(state, name));
    }
  }
  painter.done();
  return pane;
}

function note(parent, state) {
  const pane = div(parent, "note");
  const name = state.open;
  div(pane, "crumbs", `${folderOf(state, name)} / ${name}`);
  el(pane, "h1", "", name);
  div(pane, "props-head", "Properties");
  const prop = div(pane, "prop");
  const key = div(prop, "key");
  glyph(key, "text");
  el(key, "span", "", "status");
  const pill = div(prop, "pill", state.status[name] ?? "Empty");
  pill.dataset.a = "pill";
  if (state.suggest) {
    const list = div(pill, "suggest");
    for (const value of ["blocked", "in-progress", "done"]) {
      const item = div(list, "", value);
      item.dataset.a = `value:${value}`;
    }
  }
  el(pane, "hr");
  el(pane, "p", "", "Things to check before sending.");
  const items = el(pane, "ul");
  for (const text of ["Confirm the numbers", "Ask for a second pair of eyes", "Share the draft"]) el(items, "li", "", text);
}

function windowModel(parent, state, width, height) {
  const win = div(parent, `window theme-${state.theme}`);
  win.style.width = `${width}px`;
  win.style.height = `${height}px`;
  const bar = div(win, "titlebar");
  for (let i = 0; i < 3; i++) el(bar, "i");
  el(bar, "span", "", `Demo vault, ${state.theme} theme (illustration)`);
  const body = div(win, "body");
  explorer(body, state);
  note(body, state);
  return win;
}

// ---------- Menus and dialogs, from the real plugin code ----------

const demoFolder = (name) => Object.assign(new TFolder(), { path: name, name, parent: {} });

/** The items the plugin adds under "Litmus", read from its own menu code. */
function litmusItems(file) {
  const items = [];
  const collect = (list) => ({
    addItem(build) {
      const item = { title: "", icon: "", sub: null };
      const api = {
        setTitle: (v) => ((item.title = v), api),
        setIcon: (v) => ((item.icon = v), api),
        onClick: () => api,
        setSubmenu: () => ((item.sub = []), collect(item.sub)),
      };
      build(api);
      list.push(item);
    },
  });
  const handlers = {};
  const host = { app: { workspace: { on: (name, run) => (handlers[name] = run) } }, registerEvent() {} };
  LitmusPlugin.prototype.addMenus.call(host);
  handlers["file-menu"](collect(items), file);
  return items[0];
}

function menu(parent, items, x, y, theme, bottom, open) {
  const out = div(parent, `menu theme-${theme}`);
  out.style.left = `${x}px`;
  out.style.top = `${y}px`;
  for (const item of items) {
    if (!item) {
      el(out, "hr");
      continue;
    }
    // A submenu's parent stays highlighted while the submenu is open, as in Obsidian.
    const row = div(out, open === item.title ? "open" : "");
    row.dataset.a = `menu:${item.title}`;
    glyph(row, item.icon);
    el(row, "span", "", item.title);
    if (item.sub) glyph(row, "chevron-right", "more");
  }
  // Stays inside the window, as a real menu does.
  out.style.top = `${Math.min(y, bottom - out.offsetHeight)}px`;
  return out;
}

function modal(parent, opened, x, y, width, theme = "dark") {
  const out = div(parent, `modal theme-${theme}`);
  Object.assign(out.style, { position: "absolute", left: `${x}px`, top: `${y}px`, width: `${width}px`, zIndex: 6 });
  out.append(opened.titleEl, opened.contentEl);
  return out;
}

/** The plugin's own color picker for a folder. */
function picker(name) {
  const host = { app: {}, settings: defaultSettings(), applyChoice() {} };
  LitmusPlugin.prototype.pickColor.call(host, [demoFolder(name)]);
  return Modal.opened;
}

/** Right-click menu, submenu and picker, as far as `state.menu` says. */
function overlays(world, state) {
  if (!state.menu) return;
  const { step, at, folder, bottom = world.offsetHeight - 6 } = state.menu;
  if (step === "picker") {
    const box = modal(world, picker(folder), state.menu.x, state.menu.y, 460, state.theme);
    for (const button of box.querySelectorAll(".litmus-color")) {
      button.dataset.a = `color:${button.textContent}`;
    }
    return;
  }
  const litmus = litmusItems(demoFolder(folder));
  const root = [
    { title: "New note", icon: "square-pen" },
    { title: "New folder", icon: "folder-plus" },
    null,
    { title: "Rename", icon: "pencil" },
    { title: "Delete", icon: "trash-2" },
    null,
    litmus,
  ];
  const first = menu(world, root, at.x, at.y, state.theme, bottom, step === "sub" ? "Litmus" : "");
  if (step !== "sub") return;
  const entry = first.lastElementChild;
  menu(world, litmus.sub, at.x + first.offsetWidth - 2, first.offsetTop + entry.offsetTop - 5, state.theme, bottom);
}

// ---------- Animation ----------

/** Position of a `data-a` element inside the world, unaffected by the camera. */
function anchor(world, name, dx = 0.5, dy = 0.5) {
  const target = world.querySelector(`[data-a="${CSS.escape(name)}"]`);
  if (!target) throw new Error(`No anchor ${name}`);
  const a = target.getBoundingClientRect();
  const b = world.getBoundingClientRect();
  const z = b.width / world.offsetWidth || 1;
  return { x: (a.left - b.left + a.width * dx) / z, y: (a.top - b.top + a.height * dy) / z };
}

function buildWorld(parent, state, size) {
  const world = div(parent, "world");
  world.style.width = `${size.w}px`;
  world.style.height = `${size.h}px`;
  const win = windowModel(world, state, size.w - 24, size.h - 24);
  Object.assign(win.style, { position: "absolute", left: "12px", top: "12px" });
  overlays(world, state);
  return world;
}

const DWELL = 0.24;
const positions = new Map();
/** Where a cursor keyframe is: measured in the frame as it looks at that moment. */
function keyPosition(item, index) {
  const id = `${item.name}:${index}`;
  if (!positions.has(id)) {
    const key = item.cursor[index];
    let point = key.point;
    if (!point) {
      const scratch = div(document.body, "stage");
      const world = buildWorld(scratch, item.state(Math.max(0, key.t - 0.002)), item.size);
      point = anchor(world, key.a, key.dx, key.dy);
      scratch.remove();
    }
    positions.set(id, point);
  }
  return positions.get(id);
}

function cursorAt(item, t) {
  const keys = item.cursor;
  let i = 0;
  while (i < keys.length - 1 && keys[i + 1].t <= t) i++;
  const from = keyPosition(item, i);
  if (i === keys.length - 1 || t <= keys[i].t) return from;
  const to = keyPosition(item, i + 1);
  // Rests on the target, then travels before the next keyframe. It arrives a moment early on anything it
  // acts on, so the hover is seen and the click lands on a cursor that is already there.
  const arrive = keys[i + 1].t - (keys[i + 1].a ? DWELL : 0);
  const travel = Math.min(keys[i + 1].travel ?? 0.6, arrive - keys[i].t);
  const k = ease(clamp((t - (arrive - travel)) / travel));
  return { x: lerp(from.x, to.x, k), y: lerp(from.y, to.y, k) };
}

const ROW = ".nav-file-title, .nav-folder-title";

/** Highlights only what is under the cursor's tip on this frame. */
function applyHover(world, state, tip) {
  const box = world.getBoundingClientRect();
  const z = box.width / world.offsetWidth || 1;
  const under = document.elementFromPoint(box.left + tip.x * z, box.top + tip.y * z);
  if (!under || !world.contains(under)) return;
  if (!state.ghost) {
    under.closest(`.menu > div, .suggest > div, .litmus-color, ${ROW}`)?.classList.add("hover");
    return;
  }
  // Dragging: the folder under the cursor lights up, unless the note is already in it.
  const row = under.closest(ROW);
  const folder = row?.dataset.path.split("/")[0] ?? under.closest(".nav-folder-children")?.previousElementSibling.dataset.path;
  if (folder && folder !== folderOf(state, state.ghost)) world.querySelector(`[data-path="${folder}"]`).classList.add("is-drop");
}

/** Highlights on screen that the drawn cursor is not on. An open submenu's parent is the one exception. */
window.hoverErrors = () => {
  const errors = [];
  let checked = 0;
  for (const world of document.querySelectorAll(".world")) {
    const cursor = world.querySelector(".cursor")?.getBoundingClientRect();
    const z = world.getBoundingClientRect().width / world.offsetWidth || 1;
    const tip = cursor && { x: cursor.left + 2 * z, y: cursor.top + 2 * z };
    const inside = (node) => {
      const r = node.getBoundingClientRect();
      return tip && tip.x >= r.left - 0.5 && tip.x <= r.right + 0.5 && tip.y >= r.top - 0.5 && tip.y <= r.bottom + 0.5;
    };
    for (const node of world.querySelectorAll(".hover, .is-drop")) {
      checked++;
      // A drop target also covers the notes inside the folder.
      if (inside(node) || (node.matches(".is-drop") && inside(node.nextElementSibling))) continue;
      errors.push(`${node.className} "${node.textContent}"`);
    }
    for (const node of world.querySelectorAll(".is-active")) errors.push(`permanent highlight "${node.textContent}"`);
    for (const node of world.querySelectorAll(".menu > .open")) {
      if (world.querySelectorAll(".menu").length < 2) errors.push(`submenu parent "${node.textContent}" without a submenu`);
    }
  }
  return { errors, checked };
};

function drawCursor(world, item, t, state = item.state(t)) {
  const at = cursorAt(item, t);
  for (const click of item.clicks) {
    const age = t - click;
    if (age < 0 || age > 0.35) continue;
    const ring = div(world, "ripple");
    const r = 6 + age * 50;
    const p = cursorAt(item, click);
    Object.assign(ring.style, {
      left: `${p.x - r}px`,
      top: `${p.y - r}px`,
      width: `${2 * r}px`,
      height: `${2 * r}px`,
      opacity: (1 - age / 0.35).toFixed(2),
      boxSizing: "border-box",
    });
  }
  applyHover(world, state, at);
  if (state.ghost) {
    const ghost = div(world, `ghost theme-${state.theme}`, state.ghost);
    ghost.style.left = `${at.x + 12}px`;
    ghost.style.top = `${at.y + 14}px`;
  }
  const cursor = div(world, "cursor");
  cursor.innerHTML =
    '<svg viewBox="0 0 20 26" width="20" height="26"><path d="M2 2v19l5-4.5 3.2 7.5 3.6-1.6-3.2-7.2H17z" fill="#fff" stroke="#000" stroke-width="1.4"/></svg>';
  cursor.style.left = `${at.x - 2}px`;
  cursor.style.top = `${at.y - 2}px`;
}

// ---------- Items ----------

/** Status property edit: open the list, hover a value, pick it. */
function edit(state, t, open, pick, value) {
  if (t >= open && t < pick) {
    state.suggest = true;
  }
  if (t >= pick) state.status["Review notes"] = value;
}

/** Drag "Review notes" onto Personal. */
function drag(state, t, start, end) {
  if (t >= start && t < end) {
    state.ghost = "Review notes";
  }
  if (t >= end) state.moved = true;
}

const REVIEW = "row:Studio/Review notes.md";

function hero() {
  const captions = [
    [0, "Each row: project color left, status color right"],
    [0.9, "1. Mark it blocked: the right side turns red"],
    [3.3, "2. Move it: only the left color changes"],
    [6.0, "3. Mark it done: the right side turns green"],
  ];
  const end = 9.6;
  return {
    name: "hero",
    size: { w: 700, h: 370 },
    stage: { w: 700, h: 790, scale: 1.3 },
    themes: ["dark", "light"],
    caption: 19,
    end,
    captions: captions.map(([at, text], i) => ({ at, to: captions[i + 1]?.[0] ?? end, text })),
    clicks: [1.5, 2.5, 3.9, 6.7, 7.6],
    cursor: [
      { t: 0, point: { x: 330, y: 300 } },
      { t: 1.5, a: "pill" },
      { t: 2.5, a: "value:blocked" },
      { t: 3.9, a: REVIEW, dx: 0.6 },
      { t: 5.1, a: "row:Personal", dx: 0.6, travel: 1.1 },
      { t: 6.7, a: "pill", travel: 0.8 },
      { t: 7.6, a: "value:done" },
      { t: end - 0.1, point: { x: 330, y: 300 }, travel: 0.8 },
    ],
    state(t) {
      const state = baseState();
      edit(state, t, 1.5, 2.5, "blocked");
      drag(state, t, 3.9, 5.1);
      edit(state, t, 6.7, 7.6, "done");
      return state;
    },
    // Fades back to the first frame for a smooth loop.
    fade: (t) => clamp((t - (end - 0.6)) / 0.5),
  };
}

function menuSteps(state, t, s) {
  if (t >= s.right && t < s.pick) {
    const step = t < s.sub ? "root" : t < s.open ? "sub" : "picker";
    state.menu = { step, folder: "Personal", at: s.at, bottom: s.bottom, ...s.modal };
  }
  if (t < s.pick) delete state.bases.Personal;
}

function menuItem(theme) {
  const end = 7.6;
  const s = { right: 1.2, sub: 2.2, open: 3.5, pick: 4.9, at: { x: 130, y: 164 }, modal: { x: 150, y: 70 } };
  const captions = [
    [0, "Right-click a folder"],
    [2.0, "Litmus, then Set base color"],
    [3.5, "Pick a color"],
    [4.9, "Everything inside follows"],
  ];
  return {
    name: "menu",
    theme,
    size: { w: 700, h: 370 },
    stage: { w: 700, h: 420, scale: 1.3 },
    caption: 19,
    end,
    captions: captions.map(([at, text], i) => ({ at, to: captions[i + 1]?.[0] ?? end, text })),
    clicks: [s.right, s.sub, s.open, s.pick],
    cursor: [
      { t: 0, point: { x: 380, y: 260 } },
      { t: s.right, a: "row:Personal", dx: 0.5 },
      { t: s.sub, a: "menu:Litmus", dx: 0.6 },
      { t: s.open, a: "menu:Set base color", dx: 0.5 },
      { t: s.pick, a: "color:Purple", dx: 0.5 },
      { t: 6.2, point: { x: 380, y: 260 } },
    ],
    state(t) {
      const state = baseState();
      state.open = "Brief";
      state.theme = theme;
      menuSteps(state, t, s);
      return state;
    },
    fade: (t) => clamp((t - (end - 0.5)) / 0.4),
  };
}

// ---------- Frames ----------

let item = null;
let stage = null;

window.setup = (name) => {
  item = name === "hero" ? hero() : menuItem(name === "menu-light" ? "light" : "dark");
  positions.clear();
  return { end: item.end, stage: item.stage, captions: item.captions };
};

/** Draws time `t` and returns a signature, equal for frames that look the same. */
window.frame = (t) => {
  // Cursor positions are measured first, so that they do not disturb the frame.
  item.cursor.forEach((_, i) => keyPosition(item, i));
  stage?.remove();
  document.body.replaceChildren();
  stage = div(document.body, `stage theme-${item.theme ?? "dark"}`);
  stage.style.width = `${item.stage.w}px`;
  stage.style.height = `${item.stage.h}px`;
  const fade = item.fade?.(t) ?? 0;
  // The same actions in each theme, one above the other.
  (item.themes ?? [item.theme]).forEach((theme, i) => {
    const view = div(stage, "viewport");
    Object.assign(view.style, { top: `${i * item.size.h}px`, width: `${item.stage.w}px`, height: `${item.size.h}px` });
    const draw = (time) => {
      const state = { ...item.state(time), theme };
      const world = buildWorld(view, state, item.size);
      drawCursor(world, item, time, state);
      return world;
    };
    draw(t);
    if (fade > 0) {
      const first = draw(0);
      first.style.opacity = fade.toFixed(2);
      first.style.background = "var(--pm-page)";
    }
  });

  const bar = div(stage, "caption");
  bar.style.height = `${item.stage.h - item.size.h * (item.themes?.length ?? 1)}px`;
  bar.style.fontSize = `${item.caption}px`;
  // The second half of a loop fade already shows the first caption.
  const at = fade > 0.5 ? 0 : t;
  bar.textContent = item.captions.findLast((c) => at >= c.at && at < c.to)?.text ?? item.captions.at(-1).text;
  return document.body.innerHTML;
};

// ---------- Stills ----------

const NS = "http://www.w3.org/2000/svg";

/** Numbered labels with straight leader lines. `from` and `to` are stage coordinates. */
function leaders(stage, list) {
  const svg = stage.appendChild(document.createElementNS(NS, "svg"));
  svg.setAttribute("class", "leaders");
  svg.setAttribute("width", stage.offsetWidth);
  svg.setAttribute("height", stage.offsetHeight);
  const shape = (tag, attrs) => {
    const out = svg.appendChild(document.createElementNS(NS, tag));
    for (const [key, value] of Object.entries(attrs)) out.setAttribute(key, value);
  };
  list.forEach(({ n, text, side, from, to, width = 190 }) => {
    const label = div(stage, `label ${side}`);
    el(label, "b", "", String(n));
    el(label, "span", "", text);
    label.style.width = `${width}px`;
    const { offsetHeight: h } = label;
    const x = side === "left" ? from.x - width : side === "top" ? from.x - width / 2 : from.x;
    label.style.left = `${x}px`;
    label.style.top = `${side === "top" ? from.y - h : from.y - h / 2}px`;
    const start =
      side === "top" ? { x: from.x, y: from.y + 2 } : { x: from.x + (side === "left" ? 4 : -4), y: from.y };
    shape("line", { x1: start.x, y1: start.y, x2: to.x, y2: to.y, stroke: "#ffd166", "stroke-width": 1.6 });
    shape("circle", { cx: to.x, cy: to.y, r: 3, fill: "#ffd166", stroke: "#111", "stroke-width": 1 });
  });
}

function canvas(width, height) {
  document.body.replaceChildren();
  const stage = div(document.body, "stage theme-dark");
  stage.style.width = `${width}px`;
  stage.style.height = `${height}px`;
  return stage;
}

/** An explorer pane on its own, enlarged. */
function bigExplorer(stage, state, x, y, zoom) {
  const holder = div(stage, "zoomed");
  Object.assign(holder.style, { left: `${x}px`, top: `${y}px`, transform: `scale(${zoom})` });
  explorer(holder, state);
  // The stage grows to fit the enlarged pane.
  const bottom = holder.getBoundingClientRect().bottom - stage.getBoundingClientRect().top + 16;
  stage.style.height = `${Math.ceil(Math.max(bottom, stage.offsetHeight))}px`;
  return holder;
}

const bounds = (stage, node) => {
  const a = node.getBoundingClientRect();
  const b = stage.getBoundingClientRect();
  return { left: a.left - b.left, right: a.right - b.left, top: a.top - b.top, bottom: a.bottom - b.top, midX: (a.left + a.right) / 2 - b.left, midY: (a.top + a.bottom) / 2 - b.top };
};
const textBounds = (stage, node) => {
  const range = document.createRange();
  range.selectNodeContents(node);
  return bounds(stage, range);
};

const STILLS = {
  themes() {
    const stage = canvas(860, 100);
    const looks = [
      ["Soft background", {}],
      ["Bold background", { strength: "bold" }],
      ["Text only, soft", { fill: "text" }],
      ["Text only, bold", { fill: "text", strength: "bold" }],
    ];
    ["dark", "light"].forEach((theme, column) => {
      const half = div(stage, `half theme-${theme}`);
      Object.assign(half.style, { left: `${column * 430}px`, width: "430px" });
      div(half, "half-title", theme === "dark" ? "Dark theme" : "Light theme");
      for (const [name, look] of looks) {
        const state = { ...baseState(), ...look, theme, open: "", icons: true };
        state.status["Review notes"] = "blocked";
        div(half, "still-title", name).style.position = "static";
        explorer(div(half, "half-pane"), state);
      }
    });
    stage.style.height = `${stage.firstElementChild.offsetHeight}px`;
  },

  overview() {
    const stage = canvas(900, 100);
    const state = { ...baseState(), icons: true, open: "" };
    state.status["Review notes"] = "blocked";
    const pane = bigExplorer(stage, state, 262, 20, 1.5);
    const row = (path) => bounds(stage, pane.querySelector(`[data-path="${path}"]`));
    const icon = (path) => bounds(stage, pane.querySelector(`[data-path="${path}"] > .litmus-icon`));
    const out = (n, path, text) => {
      const r = row(path);
      return { n, text, side: "right", from: { x: 672, y: r.midY }, to: { x: r.right - 4, y: r.midY } };
    };
    const studio = row("Studio");
    const brief = row("Studio/Brief.md");
    const tasks = row("Studio/Tasks.md");
    leaders(stage, [
      { n: 1, text: "Base color: chosen once for a folder", side: "left", from: { x: 232, y: studio.midY }, to: { x: studio.left + 4, y: studio.midY } },
      { n: 2, text: "Inherited: notes take the folder's color", side: "left", from: { x: 232, y: brief.midY }, to: { x: brief.left + 4, y: brief.midY } },
      { n: 3, text: "Icon: optional, here from the name", side: "left", from: { x: 232, y: tasks.midY }, to: { x: icon("Studio/Tasks.md").left - 2, y: tasks.midY } },
      out(4, "Studio/Brief.md", "Signal color: from the status (done)"),
      out(5, "Studio/Review notes.md", "Badge: ! says blocked without color"),
    ]);
  },

  icons() {
    const stage = canvas(980, 100);
    const state = { ...baseState(), open: "", valueIcons: { blocked: "flag" } };
    state.status["Review notes"] = "blocked";
    div(stage, "still-title", "Icons off (default)").style.cssText += "left:20px;top:16px";
    div(stage, "still-title", "Icons on").style.cssText += "left:585px;top:16px";
    bigExplorer(stage, state, 20, 44, 1.5);
    const pane = bigExplorer(stage, { ...state, icons: true }, 585, 44, 1.5);
    const into = (n, path, text) => {
      const i = bounds(stage, pane.querySelector(`[data-path="${path}"] > .litmus-icon`));
      return { n, text, side: "left", width: 165, from: { x: 568, y: i.midY }, to: { x: i.left - 2, y: i.midY } };
    };
    leaders(stage, [
      into(1, "Studio/Brief.md", "From the file type"),
      into(2, "Studio/Review notes.md", "From its status in the value list"),
      into(3, "Studio/Tasks.md", "From a word in the name"),
      into(4, "Personal/Ideas.md", "From a word in the name"),
    ]);
  },

  why() {
    const stage = canvas(980, 100);
    const state = { ...baseState(), open: "Brief" };
    bigExplorer(stage, state, 20, 60, 1.2);
    new WhyModal({}, rowFor(state, "Brief"), settingsFor(state)).open();
    const box = modal(stage, Modal.opened, 340, 60, 420);
    const lines = [...box.querySelectorAll(".litmus-why")];
    const notes = ["Where the left color comes from", "Why the right end is that color", "How the row is filled", "Soft or bold, and who decided"];
    leaders(
      stage,
      lines.map((line, i) => {
        const text = textBounds(stage, line.lastElementChild.lastElementChild);
        return { n: i + 1, text: notes[i], side: "right", from: { x: 784, y: text.midY }, to: { x: text.right + 8, y: text.midY } };
      }),
    );
  },

  settings() {
    const settings = settingsFor({ ...baseState(), valueIcons: { blocked: "flag", "in-progress": "clock", done: "check" } });
      const plugin = { settings, knownIcon, saveSettings() {} };
    const tab = new LitmusSettingTab({}, plugin);
    const stage = canvas(720, 100);
    const box = div(stage, "card");
    Object.assign(box.style, { left: "20px", top: "20px", width: "680px", padding: "6px 22px 14px" });
    box.append(tab.containerEl);
    tab.display();
    // Keeps the part down to "Add value".
    const items = [...tab.containerEl.children];
    const appearance = items.findIndex((e) => e.textContent.startsWith("Appearance"));
    items.slice(appearance).forEach((e) => e.remove());
    const first = tab.containerEl.querySelector(".litmus-value");
    first.style.marginTop = "56px";
    stage.style.height = `${box.offsetHeight + 40}px`;
    const fields = first.querySelector(".setting-item-control").children;
    const headTop = bounds(stage, first).top;
    const notes = ["Value to match", "Color", "Badge", "Icon"];
    leaders(
      stage,
      notes.map((text, i) => {
        const f = bounds(stage, fields[i]);
        return { n: i + 1, text, side: "top", width: 100, from: { x: f.midX, y: headTop - 6 }, to: { x: f.midX, y: f.top - 1 } };
      }),
    );
  },
};

window.still = (name) => {
  STILLS[name]();
  return { width: document.querySelector(".stage").offsetWidth };
};
