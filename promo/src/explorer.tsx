// The File Explorer rows, styled by the plugin's real rowStyle, Painter and styles.css.
import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { getIconIds, setIcon } from "obsidian";
import { defaultSettings } from "../../src/data.ts";
import { Painter } from "../../src/explorer.ts";
import { rowStyle } from "../../src/resolve.ts";
import type { Look, RowDef } from "./story.ts";

let icons: Set<string> | null = null;
const knownIcon = (id: string) => (icons ??= new Set(getIconIds())).has(id) || icons.has(`lucide-${id}`);

export const PANE_W = 340;
export const PITCH = 28;
export const ROW_H = 26;
export const PAD = 10;
export const HEAD = 26;
export const paneHeight = (rows: number) => PAD * 2 + HEAD + rows * PITCH - 2;
export const rowTop = (slot: number) => PAD + HEAD + slot * PITCH;
export const rowLeft = (row: RowDef) => PAD + (row.isFolder ? 0 : 12);

export function settingsFor(look: Pick<Look, "fill" | "strength" | "icons" | "valueIcons">, bases: Record<string, string>) {
  const settings = defaultSettings();
  for (const entry of settings.values) entry.icon = look.valueIcons?.[entry.value] ?? "";
  return Object.assign(settings, {
    signal: "value" as const,
    tint: 42,
    base: bases,
    fill: look.fill,
    strength: look.strength,
    autoIcons: look.icons,
  });
}

function styleOf(row: RowDef, look: Look) {
  if (!look.colored) return null;
  const path = row.isFolder ? row.folder : `${row.folder}/${row.name}.md`;
  // The base is put on the row itself, so a moved row can change color on its own cue.
  const settings = settingsFor(look, look.base ? { [path]: look.base } : {});
  const file = row.isFolder ? undefined : { ctime: 0, mtime: 0, frontmatter: look.status ? { status: look.status } : {} };
  return rowStyle({ path, file }, settings, 0, knownIcon);
}

export function Dom({ build, style }: { build: (host: HTMLDivElement) => void; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const host = ref.current!;
    build(host);
    return () => host.replaceChildren();
  });
  return <div ref={ref} style={style} />;
}

export function Row({ row, look, style }: { row: RowDef; look: Look; style: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = ref.current!;
    const painter = new Painter(element.closest<HTMLElement>(".explorer")!);
    painter.paint(element, styleOf(row, look));
    painter.done();
  });
  const kind = row.isFolder ? "folder" : "file";
  return (
    <div ref={ref} className={`nav-${kind}-title pm-row`} data-path={row.id} style={style}>
      {row.isFolder && <Dom style={{ position: "absolute", left: 5, top: 7, display: "flex" }} build={chevron} />}
      <div className={`nav-${kind}-title-content`}>{row.name}</div>
    </div>
  );
}

function chevron(host: HTMLElement) {
  setIcon(host, "chevron-down");
  host.style.setProperty("--icon-size", "12px");
  host.style.color = "var(--text-muted)";
}

export function Pane({ width = PANE_W, rows, children }: { width?: number; rows: number; children: ReactNode }) {
  return (
    <div className="explorer pm-pane" style={{ width, height: paneHeight(rows) }}>
      <div className="pm-head">Files</div>
      {children}
    </div>
  );
}

/** A still pane: the given rows in order, each with its look. */
export function SimplePane({ rows, look, width = PANE_W }: { rows: RowDef[]; look: (row: RowDef) => Look; width?: number }) {
  return (
    <Pane rows={rows.length} width={width}>
      {rows.map((row, slot) => (
        <Row key={row.id} row={row} look={look(row)} style={{ top: rowTop(slot), left: rowLeft(row), width: width - PAD - rowLeft(row) }} />
      ))}
    </Pane>
  );
}
