// What happens on which word: row looks, the moving note, pop-ups and camera punches.
import type { Fill, Strength } from "../../src/data.ts";
import type { Timeline } from "./timeline.ts";

export interface Look {
  colored: boolean;
  base: string | null;
  status: string | null;
  fill: Fill;
  strength: Strength;
  icons: boolean;
  /** Icons set on the value list, by status. */
  valueIcons?: Record<string, string>;
}

export interface RowDef {
  id: string;
  name: string;
  folder: "Studio" | "Personal";
  isFolder?: boolean;
}

export const ROWS: RowDef[] = [
  { id: "studio", name: "Studio", folder: "Studio", isFolder: true },
  { id: "brief", name: "Brief", folder: "Studio" },
  { id: "review", name: "Review notes", folder: "Studio" },
  { id: "tasks", name: "Tasks", folder: "Studio" },
  { id: "personal", name: "Personal", folder: "Personal", isFolder: true },
  { id: "ideas", name: "Ideas", folder: "Personal" },
  { id: "reading", name: "Reading list", folder: "Personal" },
  { id: "trip", name: "Trip plan", folder: "Personal" },
];
/** Order from the top once "Review notes" has moved to Personal. */
export const MOVED = ["studio", "brief", "tasks", "personal", "ideas", "reading", "review", "trip"];

export const STATUS: Record<string, string> = {
  brief: "done",
  review: "in-progress",
  tasks: "in-progress",
  ideas: "done",
  trip: "in-progress",
};

export interface Change {
  at: number;
  seconds: number;
  wipe: "left" | "right";
  patch: Partial<Look>;
}

export function rowChanges(row: RowDef, index: number, { at }: Timeline): Change[] {
  const out: Change[] = [];
  const add = (time: number, wipe: Change["wipe"], patch: Partial<Look>, seconds = 0.3) =>
    out.push({ at: time, seconds, wipe, patch });

  add(at("scene2", "gives") + index * 0.05, "left", { colored: true });
  if (row.folder === "Personal") {
    const word = row.id === "personal" ? "color" : row.id === "ideas" ? "everything" : row.id === "reading" ? "inside" : "follows";
    add(at("scene3", word), "left", { base: "purple" });
  }
  if (row.id === "review") {
    // Finishes just as "red" is said.
    add(at("scene4", "red") - 0.15, "right", { status: "blocked" }, 0.25);
    add(at("scene4", "left"), "left", { base: "purple" });
  }
  add(at("scene5", "bold"), "left", { strength: "bold" }, 0.25);
  add(at("scene5", "stripe"), "left", { fill: "bottom" }, 0.25);
  add(at("scene5", "text"), "left", { fill: "text" }, 0.25);
  add(at("scene5", "icons"), "left", { fill: "background", strength: "soft", icons: true }, 0.25);
  return out;
}

export const startLook = (row: RowDef): Look => ({
  colored: false,
  base: row.folder === "Studio" ? "blue" : null,
  status: STATUS[row.id] ?? null,
  fill: "background",
  strength: "soft",
  icons: false,
});

export interface Pop {
  from: number;
  to: number;
  side: "left" | "right";
  /** The row it points at. */
  row: string;
  title: string;
  note?: string;
  kind?: "question" | "bad";
  /** When a newer look label appears, the older one dims. */
  dimAt?: number;
}

export function pops({ at, starts, end }: Timeline): Pop[] {
  const gives = at("scene2", "gives");
  const looks = (["soft", "bold", "stripe", "text", "icons"] as const).map((w) => at("scene5", w));
  const lookNames = ["Soft", "Bold", "Stripe", "Text only", "Icons"];
  const lookNotes = ["a gentle tint", "solid color", "a thin line", "the name itself", "optional"];
  const lookEnd = [looks[2], looks[3], looks[4], starts.scene6, starts.scene6];
  return [
    { from: at("scene1", "need"), to: at("scene1", "can't"), side: "left", row: "review", title: "?", kind: "question" },
    { from: at("scene1", "need") + 0.2, to: at("scene1", "can't"), side: "right", row: "ideas", title: "?", kind: "question" },
    { from: at("scene1", "can't"), to: gives - 0.1, side: "right", row: "tasks", title: "No idea", kind: "bad" },
    { from: at("scene2", "two"), to: at("scene3", "left") - 0.05, side: "left", row: "review", title: "Left" },
    { from: at("scene2", "two") + 0.12, to: at("scene3", "left") - 0.05, side: "right", row: "review", title: "Right" },
    { from: at("scene3", "left"), to: at("scene3", "color") - 0.05, side: "left", row: "review", title: "Project", note: "where it belongs" },
    { from: at("scene3", "color"), to: starts.scene4, side: "left", row: "personal", title: "Color once", note: "on the folder" },
    { from: at("scene4", "right"), to: at("scene4", "blocked") - 0.1, side: "right", row: "review", title: "Status", note: "how it is doing" },
    { from: at("scene4", "blocked"), to: at("scene4", "move"), side: "right", row: "review", title: "status: blocked" },
    { from: at("scene4", "left"), to: starts.scene5, side: "left", row: "review", title: "New project", note: "left changes" },
    { from: at("scene4", "left") + 0.1, to: starts.scene5, side: "right", row: "review", title: "Still blocked", note: "right stays", kind: "bad" },
    ...looks.map((from, i): Pop => ({
      from,
      // The light theme label needs the right side.
      to: i === 3 ? Math.min(lookEnd[i], at("scene5", "if")) : lookEnd[i],
      side: i % 2 ? "right" : "left",
      row: i % 2 ? "reading" : "brief",
      title: lookNames[i],
      note: lookNotes[i],
      dimAt: looks[i + 1],
    })),
    { from: at("scene5", "if"), to: starts.scene6, side: "right", row: "reading", title: "Light and dark", note: "themes" },
    { from: at("scene6", "never"), to: at("scene6", "litmus"), side: "right", row: "tasks", title: "Settings only", note: "notes untouched" },
  ].filter((p) => p.from < end) as Pop[];
}

/** Camera punches: from each time on, ease to this zoom and point of interest. */
export function camera({ at, starts }: Timeline) {
  const key = (time: number, zoom: number, row: string) => ({ at: time, zoom, row });
  return [
    key(0, 1, "tasks"),
    key(at("scene1", "need"), 1.04, "review"),
    key(at("scene2", "gives"), 1, "tasks"),
    key(at("scene3", "left"), 1.07, "brief"),
    key(at("scene3", "color"), 1.07, "reading"),
    key(at("scene4", "right"), 1.05, "review"),
    key(at("scene4", "blocked"), 1.09, "review"),
    key(at("scene4", "move"), 1.02, "personal"),
    key(at("scene4", "left"), 1.09, "review"),
    key(starts.scene5, 1, "tasks"),
    key(at("scene6", "never"), 1.05, "tasks"),
  ];
}
