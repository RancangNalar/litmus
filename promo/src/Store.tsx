// Store screenshots, 1200x800. Rows, menu, dialog and settings are drawn by the plugin's own code.
import { useRef, useLayoutEffect, useState, type ComponentType, type ReactNode } from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";
import { Modal, TFolder, setIcon } from "obsidian";
import LitmusPlugin from "../../src/main.ts";
import { WhyModal } from "../../src/modals.ts";
import { LitmusSettingTab } from "../../src/settings.ts";
import { Dom, PAD, PANE_W, ROW_H, SimplePane, paneHeight, rowLeft, rowTop, settingsFor } from "./explorer.tsx";
import { ROWS, STATUS, startLook, type Look, type RowDef } from "./story.ts";

const BASES = { Studio: "blue", Personal: "purple" };
const VALUE_ICONS: Record<string, string> = { blocked: "flag", "in-progress": "clock", done: "check" };

const lookOf = (patch: Partial<Look> = {}) => (row: RowDef): Look => ({
  ...startLook(row),
  colored: true,
  base: BASES[row.folder],
  status: row.id === "review" ? "blocked" : (STATUS[row.id] ?? null),
  ...patch,
});
const pick = (...ids: string[]) => ids.map((id) => ROWS.find((r) => r.id === id)!);
const SHORT = pick("studio", "brief", "review", "tasks", "personal", "ideas");

function Frame({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <AbsoluteFill className="theme-dark pm-store" style={{ background: "#111113" }}>
      <div className="pm-title"><Img src={staticFile("icon.svg")} /><div><b>{title}</b><span>{sub}</span></div></div>
      {children}
    </AbsoluteFill>
  );
}

function Scaled({ x, y, scale, children }: { x: number; y: number; scale: number; children: ReactNode }) {
  return <div style={{ position: "absolute", left: x, top: y, transformOrigin: "0 0", transform: `scale(${scale})` }}>{children}</div>;
}

function Hero() {
  const scale = 2.2;
  const x = 600 - (PANE_W * scale) / 2;
  const y = 150;
  const point = (slot: number) => y + (rowTop(slot) + ROW_H / 2) * scale;
  const callouts: [side: "left" | "right", slot: number, to: number, title: string, text: string][] = [
    ["left", 0, rowLeft(ROWS[0]), "Base color", "chosen once for a folder"],
    ["left", 3, rowLeft(ROWS[3]), "Inherited", "notes follow their folder"],
    ["right", 1, PANE_W - PAD, "Signal color", "from the status: done"],
    ["right", 2, PANE_W - PAD, "Badge", "! also says blocked"],
    ["right", 3, PANE_W - PAD, "Signal color", "in progress"],
  ];
  return (
    <Frame title="Litmus" sub="Left says where it belongs. Right says how it is doing.">
      <Scaled x={x} y={y} scale={scale}>
        <SimplePane rows={ROWS} look={lookOf()} />
      </Scaled>
      {callouts.map(([side, slot, to, title, text], i) => {
        const tip = x + to * scale + (side === "left" ? -3 : 3);
        const edge = side === "left" ? x - 24 : x + PANE_W * scale + 24;
        return (
          <div key={i}>
            <div className="pm-leader" style={{ top: point(slot) - 1, left: Math.min(tip, edge), width: Math.abs(tip - edge) }} />
            <div className="pm-callout" style={{ top: point(slot), textAlign: side === "left" ? "right" : "left",
              ...(side === "left" ? { right: 1200 - edge + 6 } : { left: edge + 6 }) }}>
              <b>{title}</b>{text}
            </div>
          </div>
        );
      })}
    </Frame>
  );
}

function Looks() {
  const looks: [string, Partial<Look>][] = [
    ["Soft background", {}],
    ["Bold background", { strength: "bold" }],
    ["Top stripe", { fill: "top", strength: "bold" }],
    ["Bottom stripe", { fill: "bottom", strength: "bold" }],
    ["Text only", { fill: "text", strength: "bold" }],
    ["With automatic icons", { icons: true }],
  ];
  const scale = 1.2;
  const width = 300;
  return (
    <Frame title="Pick your look" sub="Background, stripe or text. Soft or bold. Icons are optional.">
      {looks.map(([name, patch], i) => {
        const x = 42 + (i % 3) * 378;
        const y = 138 + Math.floor(i / 3) * 325;
        return (
          <div key={name}>
            <div className="pm-label" style={{ left: x, top: y }}>{name}</div>
            <Scaled x={x} y={y + 34} scale={scale}>
              <SimplePane rows={SHORT} look={lookOf(patch)} width={width} />
            </Scaled>
          </div>
        );
      })}
    </Frame>
  );
}

const folder = (name: string) => Object.assign(new TFolder(), { path: name, name, parent: {} });

interface Item { title: string; icon: string; sub: Item[] | null }

/** The items the plugin puts under "Litmus", read from its own menu code. */
function litmusItems(): Item {
  const items: Item[] = [];
  const collect = (list: Item[]) => ({
    addItem(build: (api: object) => void) {
      const item: Item = { title: "", icon: "", sub: null };
      const api = {
        setTitle: (v: string) => ((item.title = v), api),
        setIcon: (v: string) => ((item.icon = v), api),
        onClick: () => api,
        setSubmenu: () => ((item.sub = []), collect(item.sub)),
      };
      build(api);
      list.push(item);
    },
  });
  const handlers: Record<string, (menu: unknown, file: unknown) => void> = {};
  const host = {
    app: { workspace: { on: (name: string, run: (menu: unknown, file: unknown) => void) => (handlers[name] = run) } },
    registerEvent() {},
  };
  (LitmusPlugin.prototype as unknown as { addMenus(this: typeof host): void }).addMenus.call(host);
  handlers["file-menu"](collect(items), folder("Personal"));
  return items[0];
}

function menu(host: HTMLElement, items: (Item | null)[], hover: string) {
  const out = host.appendChild(document.createElement("div"));
  out.className = "menu pm-menu";
  for (const item of items) {
    if (!item) {
      out.appendChild(document.createElement("hr"));
      continue;
    }
    const row = out.appendChild(document.createElement("div"));
    if (item.title === hover) row.className = "hover";
    setIcon(row.appendChild(document.createElement("span")), item.icon);
    row.appendChild(document.createElement("span")).textContent = item.title;
    if (item.sub) {
      const more = row.appendChild(document.createElement("span"));
      more.className = "more";
      setIcon(more, "chevron-right");
    }
  }
  return out;
}

function menus(host: HTMLDivElement) {
  const litmus = litmusItems();
  const plain = (title: string, icon: string): Item => ({ title, icon, sub: null });
  const first = menu(host, [
    plain("New note", "square-pen"), plain("New folder", "folder-plus"), null,
    plain("Rename", "pencil"), plain("Delete", "trash-2"), null, litmus,
  ], "Litmus");
  Object.assign(first.style, { left: "0px", top: "0px" });
  const entry = first.lastElementChild as HTMLElement;
  const second = menu(host, litmus.sub!, litmus.sub![0].title);
  Object.assign(second.style, { left: `${first.offsetWidth - 2}px`, top: `${entry.offsetTop - 5}px` });
}

function FolderMenu() {
  return (
    <Frame title="Color a folder once" sub="Right-click, Litmus, Set base color. Everything inside follows.">
      <Scaled x={50} y={170} scale={2}>
        <SimplePane rows={ROWS} look={lookOf()} width={250} />
      </Scaled>
      <Scaled x={300} y={270} scale={1.65}>
        <Dom build={menus} />
      </Scaled>
    </Frame>
  );
}

function why(host: HTMLDivElement) {
  const settings = settingsFor({ fill: "background", strength: "soft", icons: false }, BASES);
  const row = { path: "Studio/Review notes.md", file: { ctime: 0, mtime: 0, frontmatter: { status: "blocked" } } };
  new WhyModal({} as never, row, settings).open();
  const opened = (Modal as unknown as { opened: { titleEl: HTMLElement; contentEl: HTMLElement } }).opened;
  const box = host.appendChild(document.createElement("div"));
  box.className = "modal";
  box.style.width = "420px";
  box.append(opened.titleEl, opened.contentEl);
}

function Why() {
  return (
    <Frame title="Why this color?" sub="Every row can tell you where both of its ends come from.">
      <Scaled x={50} y={175} scale={1.7}>
        <SimplePane rows={ROWS} look={lookOf()} width={230} />
      </Scaled>
      <Scaled x={475} y={200} scale={1.6}>
        <Dom build={why} />
      </Scaled>
    </Frame>
  );
}

function settingsPage(host: HTMLDivElement) {
  const settings = settingsFor({ fill: "background", strength: "soft", icons: true }, BASES);
  for (const entry of settings.values) entry.icon = VALUE_ICONS[entry.value] ?? "";
  const plugin = { settings, knownIcon: () => true, saveSettings() {} };
  const tab = new LitmusSettingTab({} as never, plugin as never);
  const box = host.appendChild(document.createElement("div"));
  box.className = "card";
  Object.assign(box.style, { position: "relative", width: "660px", padding: "6px 22px 14px" });
  box.append(tab.containerEl);
  tab.display();
  // Keeps the part above "Appearance".
  const items = [...tab.containerEl.children];
  items.slice(items.findIndex((e) => e.textContent!.startsWith("Appearance"))).forEach((e) => e.remove());
}

function Settings() {
  // The settings card's height depends on its text, so it is scaled to fit once laid out.
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1.1);
  useLayoutEffect(() => {
    const height = ref.current!.offsetHeight;
    if (height > 0) setScale(Math.min(1.1, 645 / height));
  }, []);
  const shown = pick("studio", "brief", "review", "tasks", "personal", "ideas", "reading", "trip");
  return (
    <Frame title="Your values, your colors" sub="Status colors, badges and optional icons, set in settings.">
      <Scaled x={28} y={135} scale={scale}>
        <div ref={ref}><Dom build={settingsPage} /></div>
      </Scaled>
      <div className="pm-label" style={{ left: 814, top: 150 }}>Automatic icons on</div>
      <Scaled x={814} y={190} scale={1.4}>
        <SimplePane rows={shown} look={lookOf({ icons: true, valueIcons: VALUE_ICONS })} width={255} />
      </Scaled>
      <div className="pm-note" style={{ left: 814, top: 190 + paneHeight(shown.length) * 1.4 + 14 }}>
        From the status, a word in the name, or the file type.
      </div>
    </Frame>
  );
}

export const STORE: [string, ComponentType][] = [
  ["01-hero", Hero],
  ["02-looks", Looks],
  ["03-folder-menu", FolderMenu],
  ["04-why", Why],
  ["05-settings", Settings],
];
