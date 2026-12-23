// Copies the narration into public/vo and measures each clip.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const source = process.env.VO_DIR ?? path("../../Scratch/promo/vo-v2/");
const target = path("../public/vo/");

mkdirSync(target, { recursive: true });
const durations = {};
for (let i = 1; i <= 6; i++) {
  const clip = `${source.replace(/[\\/]$/, "")}/scene${i}.mp3`;
  if (!existsSync(clip)) throw new Error(`Narration clip scene${i}.mp3 is missing (see promo/README.md).`);
  copyFileSync(clip, `${target}scene${i}.mp3`);
  const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", clip], { encoding: "utf8" });
  if (probe.status !== 0) throw new Error("ffprobe failed. Install ffmpeg and put it on PATH.");
  durations[`scene${i}`] = Number(probe.stdout);
}
writeFileSync(`${target}durations.json`, JSON.stringify(durations));
