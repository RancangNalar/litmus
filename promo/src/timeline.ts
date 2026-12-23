// Every time in the video comes from the narration: scene lengths from the clips, motion from words.
// To swap the voice, replace the clips and words.json.
import words from "../words.json";

export const FPS = 30;
/** Silence before and after each clip, and the extra hold on the end card. */
const LEAD = 0.15;
const TAIL = 0.25;
const HOLD = 0.8;
/** More air where the picture needs time after the words: the light theme, at the end of scene 5. */
const AIR: Record<string, number> = { scene5: 0.7 };

export type Scene = keyof typeof words;
export type Durations = Record<Scene, number>;

const plain = (word: string) => word.toLowerCase().replace(/[’]/g, "'").replace(/[^a-z0-9']/g, "");

export function makeTimeline(durations: Durations) {
  const scenes = Object.keys(words) as Scene[];
  const starts = {} as Record<Scene, number>;
  let end = 0;
  for (const scene of scenes) {
    starts[scene] = end;
    end += LEAD + durations[scene] + TAIL + (AIR[scene] ?? 0);
  }
  end += HOLD;

  /** When the narration starts saying `word` (the nth time) in `scene`, in seconds. */
  const at = (scene: Scene, word: string, occurrence = 1): number => {
    const found = words[scene].filter((w) => plain(w.word) === plain(word))[occurrence - 1];
    if (!found) {
      throw new Error(`Cue word "${word}" (number ${occurrence}) is not in ${scene} of words.json.`);
    }
    return starts[scene] + LEAD + found.start;
  };

  const lines: [Scene, string | null, string][] = [
    ["scene1", null, "Which notes need you today?"],
    ["scene1", "your", "Your file list can't tell you."],
    ["scene2", null, "Litmus can."],
    ["scene2", "it", "It gives each row two colors."],
    ["scene3", null, "The left shows where a note belongs."],
    ["scene3", "color", "Color a folder once, and everything inside follows."],
    ["scene4", null, "The right shows how it's doing."],
    ["scene4", "mark", "Mark a note blocked, and it turns red."],
    ["scene4", "move", "Move it to another project, and only the left side changes."],
    ["scene5", null, "Keep it soft, make it bold,"],
    ["scene5", "use", "use a stripe, or color just the text."],
    ["scene5", "add", "Add icons if you like."],
    ["scene6", null, "Your notes are never modified."],
    ["scene6", "litmus", "Litmus. See what needs attention, right in your file list."],
  ];
  const from = lines.map(([scene, word]) => (word ? at(scene, word) : starts[scene]));
  const captions = lines.map(([, , text], i) => ({ text, at: from[i], to: from[i + 1] ?? end }));

  return { at, starts, end, captions, clips: scenes.map((scene) => ({ scene, at: starts[scene] + LEAD })) };
}

export type Timeline = ReturnType<typeof makeTimeline>;
