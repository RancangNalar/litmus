// node scripts/render.mjs store            the five store screenshots into docs/images/store/
// node scripts/render.mjs check            stills at every cue and just after, into Scratch/promo/check/
// node scripts/render.mjs video [from to]  Scratch/promo/promo.mp4 and promo.srt (a range gives a small draft)
import { bundle } from "@remotion/bundler";
import { openBrowser, renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { webpackOverride } from "../webpack-override.mjs";
import "./prepare.mjs";

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const out = path("../../Scratch/promo/");
const [mode = "video", from, to] = process.argv.slice(2);
// Set BROWSER_EXECUTABLE to reuse a browser; otherwise Remotion fetches its own on first use.
const browserExecutable = process.env.BROWSER_EXECUTABLE || null;

mkdirSync(out, { recursive: true });
const serveUrl = await bundle({ entryPoint: path("../src/index.ts"), publicDir: path("../public"), webpackOverride });
const browser = await openBrowser("chrome", { browserExecutable });
const common = { serveUrl, puppeteerInstance: browser, browserExecutable };
const compose = (id) => selectComposition({ ...common, id });

function ffmpeg(args) {
  const run = spawnSync("ffmpeg", args, { encoding: "utf8", maxBuffer: 1 << 26 });
  if (run.status !== 0) throw new Error(`ffmpeg failed:\n${run.stderr?.slice(-2000)}`);
  return run.stderr;
}

const srtTime = (s) => new Date(Math.round(s * 1000)).toISOString().slice(11, 23).replace(".", ",");

try {
  if (mode === "store") {
    const folder = path("../../docs/images/store/");
    mkdirSync(folder, { recursive: true });
    for (const id of ["01-hero", "02-looks", "03-folder-menu", "04-why", "05-settings"]) {
      await renderStill({ ...common, composition: await compose(id), output: `${folder}${id}.png` });
      console.log(`docs/images/store/${id}.png`);
    }
  } else if (mode === "check") {
    const composition = await compose("Promo");
    const folder = `${out}check/`;
    rmSync(folder, { recursive: true, force: true });
    let n = 0;
    for (const cue of composition.props.cues) {
      for (const after of [0.07, 0.55]) {
        const frame = Math.min(composition.durationInFrames - 1, Math.round((cue + after) * composition.fps));
        await renderStill({ ...common, composition, frame, scale: 0.4, output: `${folder}${String(n++).padStart(3, "0")}.png` });
      }
      console.log(`cue ${cue.toFixed(2)} s -> ${String(n - 2).padStart(3, "0")}, ${String(n - 1).padStart(3, "0")}`);
    }
  } else {
    const composition = await compose("Promo");
    const draft = from !== undefined;
    const raw = `${out}raw.mp4`;
    await renderMedia({
      ...common,
      composition,
      codec: "h264",
      pixelFormat: "yuv420p",
      colorSpace: "bt709",
      crf: 19,
      jpegQuality: 95,
      scale: draft ? 0.4 : 1,
      frameRange: draft ? [Math.round(from * composition.fps), Math.round(to * composition.fps)] : null,
      outputLocation: raw,
    });
    const final = `${out}${draft ? "promo-draft" : "promo"}.mp4`;
    const clean = ["-map_metadata", "-1", "-bitexact", "-movflags", "+faststart"];
    if (draft) {
      ffmpeg(["-y", "-i", raw, "-c", "copy", ...clean, final]);
    } else {
      // Two passes to reach -16 LUFS; the picture is copied untouched.
      const target = "loudnorm=I=-16:TP=-1.5:LRA=11";
      const report = ffmpeg(["-hide_banner", "-nostats", "-i", raw, "-vn", "-af", `${target}:print_format=json`, "-f", "null", "-"]);
      const m = JSON.parse(report.slice(report.lastIndexOf("{"), report.lastIndexOf("}") + 1));
      const filter = `${target}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}` +
        `:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
      ffmpeg(["-y", "-i", raw, "-c:v", "copy", "-af", filter, "-c:a", "aac", "-b:a", "192k", "-ar", "48000", ...clean, final]);
      writeFileSync(`${out}promo.srt`, composition.props.captions
        .map((c, i) => `${i + 1}\n${srtTime(c.at)} --> ${srtTime(c.to)}\n${c.text}\n`).join("\n"));
    }
    rmSync(raw, { force: true });
    console.log(final.replace(out, "Scratch/promo/"));
  }
} finally {
  await browser.close({ silent: true });
}
