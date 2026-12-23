import { Audio } from "@remotion/media";
import { AbsoluteFill, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame } from "remotion";
import { PAD, PANE_W, Pane, ROW_H, Row, paneHeight, rowLeft, rowTop } from "./explorer.tsx";
import { FPS, makeTimeline, type Durations } from "./timeline.ts";
import { MOVED, ROWS, camera, pops, rowChanges, startLook, type Look, type Pop, type RowDef } from "./story.ts";

/** Screen pixels per explorer pixel before any camera punch. */
const SCALE = 3;
/** The picture above the captions. */
const VIEW_H = 920;
const TAGLINE = "Left says where it belongs. Right says how it is doing.";
const YELLOW = "#ffd166";

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => clamp(v) * clamp(v) * (3 - 2 * clamp(v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const pop = (t: number, from: number) =>
  t < from ? 0 : spring({ frame: (t - from) * FPS, fps: FPS, config: { damping: 13, stiffness: 190, mass: 0.7 } });

export function Video({ durations }: { durations: Durations }) {
  const t = useCurrentFrame() / FPS;
  const timeline = makeTimeline(durations);
  const { at } = timeline;

  // The note that moves.
  const move = smooth((t - at("scene4", "move")) / 0.8);
  const slot = (id: string) => lerp(ROWS.findIndex((r) => r.id === id), MOVED.indexOf(id), move);
  const rowNamed = (id: string) => ROWS.find((r) => r.id === id)!;
  const middle = (id: string) => rowTop(slot(id)) + ROW_H / 2;

  // Camera.
  const keys = camera(timeline);
  const last = keys.findLastIndex((k) => t >= k.at);
  const now = keys[last];
  const before = keys[last - 1] ?? now;
  const k = smooth((t - now.at) / 0.5);
  const zoom = SCALE * lerp(before.zoom, now.zoom, k);
  const focus = lerp(middle(before.row), middle(now.row), k);
  const height = paneHeight(ROWS.length);
  const top = Math.min(14, Math.max(VIEW_H - 14 - height * zoom, VIEW_H / 2 - focus * zoom));
  const left = 960 - (PANE_W / 2) * zoom;

  // The window turns light on "if", left to right, and back to dark for the last scene.
  const light = t < timeline.starts.scene6 ? smooth((t - at("scene5", "if")) / 0.45) : 0;

  const caption = timeline.captions.findLast((c) => t >= c.at)!.text;
  const card = smooth((t - at("scene6", "litmus") + 0.1) / 0.3);

  return (
    <AbsoluteFill className="theme-dark pm-video" style={{ background: "#111113" }}>
      {timeline.clips.map((clip) => (
        <Sequence key={clip.scene} from={Math.round(clip.at * FPS)} layout="none">
          <Audio src={staticFile(`vo/${clip.scene}.mp3`)} />
        </Sequence>
      ))}

      {(["dark", "light"] as const).filter((theme) => (theme === "dark" ? light < 1 : light > 0)).map((theme) => (
        <div key={theme} className={`theme-${theme}`} style={{ position: "absolute", left, top, transformOrigin: "0 0",
          transform: `scale(${zoom})`, background: "none",
          clipPath: theme === "dark" ? `inset(0 0 0 ${light * 100}%)` : `inset(0 ${(1 - light) * 100}% 0 0)` }}>
          <Pane rows={ROWS.length}>
            {ROWS.map((row, i) => (
              <RowStack key={row.id} row={row} index={i} t={t} timeline={timeline} top={rowTop(slot(row.id))}
                lifted={row.id === "review" && move > 0 && move < 1} />
            ))}
            <Edges side="left" from={at("scene3", "left")} to={at("scene3", "color")} t={t} slot={slot} />
            <Edges side="right" from={at("scene4", "right")} to={at("scene4", "mark")} t={t} slot={slot} />
          </Pane>
        </div>
      ))}

      {pops(timeline).map((p, i) => (
        <Popup key={i} p={p} t={t}
          y={top + middle(p.row) * zoom}
          edge={p.side === "left" ? left : left + PANE_W * zoom} />
      ))}

      {t < at("scene3", "left") && <div className="pm-illustration">Illustration</div>}

      {card > 0 && (
        <div className="pm-card" style={{ opacity: card, height: VIEW_H }}>
          <Img src={staticFile("icon.svg")} style={{ width: 280, height: 280, transform: `scale(${0.8 + 0.2 * pop(t, at("scene6", "litmus"))})` }} />
          <b>Litmus</b>
          <span>{TAGLINE}</span>
        </div>
      )}

      <div className="pm-caption" style={{ top: VIEW_H, height: 1080 - VIEW_H }}>{caption}</div>
    </AbsoluteFill>
  );
}

/** One row, wiping from its previous look to the current one, so the two never overlap. */
function RowStack({ row, index, t, timeline, top, lifted }: {
  row: RowDef; index: number; t: number; timeline: ReturnType<typeof makeTimeline>; top: number; lifted: boolean;
}) {
  let look: Look = startLook(row);
  let previous = look;
  let progress = 1;
  let wipe = "left";
  for (const change of rowChanges(row, index, timeline).sort((a, b) => a.at - b.at)) {
    if (t < change.at) break;
    const next = { ...look, ...change.patch };
    // A change that alters nothing must not cut the running one short.
    if (JSON.stringify(next) === JSON.stringify(look)) continue;
    previous = look;
    look = next;
    progress = smooth((t - change.at) / change.seconds);
    wipe = change.wipe;
  }
  const style = {
    top,
    left: rowLeft(row),
    width: PANE_W - PAD - rowLeft(row),
    zIndex: lifted ? 2 : 1,
    ...(lifted ? { boxShadow: "0 6px 14px #000c", backgroundColor: "#333" } : {}),
  };
  if (progress >= 1) return <Row row={row} look={look} style={style} />;
  const rest = `${((1 - progress) * 100).toFixed(2)}%`;
  const done = `${(progress * 100).toFixed(2)}%`;
  const layer = (kind: "old" | "new") => {
    const newClip = wipe === "left" ? `inset(0 ${rest} 0 0)` : `inset(0 0 0 ${rest})`;
    const oldClip = wipe === "left" ? `inset(0 0 0 ${done})` : `inset(0 ${done} 0 0)`;
    return { clipPath: kind === "new" ? newClip : oldClip };
  };
  return (
    <>
      <Row key="old" row={row} look={previous} style={{ ...style, ...layer("old") }} />
      <Row key="new" row={row} look={look} style={{ ...style, ...layer("new") }} />
    </>
  );
}

/** Glowing marks just outside one end of every colored row. */
function Edges({ side, from, to, t, slot }: { side: "left" | "right"; from: number; to: number; t: number; slot: (id: string) => number }) {
  if (t < from || t >= to) return null;
  const rows = ROWS.filter((r) => (side === "left" ? r.folder === "Studio" : !r.isFolder && r.id !== "reading"));
  return (
    <>
      {rows.map((row, i) => (
        <div key={row.id} className="pm-edge" style={{
          top: rowTop(slot(row.id)) + 2,
          left: side === "left" ? rowLeft(row) - 6 : PANE_W - PAD + 3,
          height: ROW_H - 4,
          transform: `scaleY(${pop(t, from + i * 0.04)})`,
          opacity: 0.75 + 0.25 * Math.cos((t - from) * 7),
        }} />
      ))}
    </>
  );
}

/** A bubble in the side margin with a pointer that stops at the pane's edge, so it never covers a row. */
function Popup({ p, t, y, edge }: { p: Pop; t: number; y: number; edge: number }) {
  if (t < p.from || t >= p.to) return null;
  const grow = pop(t, p.from);
  const fade = interpolate(t, [p.to - 0.12, p.to], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const dim = p.dimAt !== undefined && t >= p.dimAt ? 0.45 : 1;
  const left = p.side === "left";
  const gap = 46;
  const color = p.kind === "bad" ? "#ff6b73" : YELLOW;
  return (
    <div style={{ opacity: fade * dim }}>
      <div style={{ position: "absolute", top: y - 3, height: 6, width: gap - 12, borderRadius: 3, background: color,
        left: left ? edge - gap : edge + 12, opacity: clamp(grow) }} />
      <div className={`pm-pop${p.kind === "question" ? " pm-question" : ""}`} style={{
        top: y,
        ...(left ? { right: 1920 - edge + gap } : { left: edge + gap }),
        maxWidth: (1920 - 1020 * 1.09) / 2 - gap - 16,
        borderColor: color,
        transformOrigin: left ? "100% 50%" : "0 50%",
        transform: `translateY(-50%) scale(${grow})`,
      }}>
        <strong style={{ color }}>{p.title}</strong>
        {p.note && <small>{p.note}</small>}
      </div>
    </div>
  );
}
