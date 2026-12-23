# Promo video, store screenshots and GIFs

`promo/` is its own package. The plugin does not depend on it. Explorer rows in every picture are drawn by the plugin's real `Painter`, `rowStyle` and `styles.css`, with `obsidian` swapped for `scripts/lib/obsidian-stub.js`. These are illustrations, not screenshots.

| Output | Made by |
| --- | --- |
| `Scratch/promo/promo.mp4`, `promo.srt` | `promo/`: `npm run video` |
| `docs/images/store/*.png` (1200x800) | `promo/`: `npm run store` |
| `docs/images/hero.gif` (dark and light), `menu.gif`, `menu-light.gif`, `themes.png` and the other README images | repo root: `npm run media` |
| `Scratch/promo/preview.html` | repo root: `npm run media -- preview` |

## Setup

1. Install Node, and put `ffmpeg` and `ffprobe` on PATH.
2. `npm install` at the repo root (the stub uses `lucide-static` from there), then `npm install` in `promo/`.
3. On first use Remotion downloads its own headless browser. To reuse one you have, set `BROWSER_EXECUTABLE` to a `chrome-headless-shell` executable.

## Swap the voice

1. Put `scene1.mp3` to `scene6.mp3` in `Scratch/promo/vo-v2/` (or point `VO_DIR` at another folder).
2. Regenerate the word timings. This needs Python with `faster-whisper` and `numpy`:

   ```
   python scripts/transcribe.py ../Scratch/promo/vo-v2
   ```

   The script decodes with ffmpeg, because faster-whisper's own decoder fails with newer PyAV. It writes `words.json`.
3. Read its output. Fix by hand any word it flags or misheard. In the current file, `color` in scene 3 was moved from 2.8 s to 2.57 s, where speech resumes: Whisper gave it no length. The script overwrites this, so check it again.

All motion is cued by word (`at("scene4", "blocked")`), so nothing else changes. A missing cue word stops the render with its name. Captions are the script itself, in `src/timeline.ts`.

## Preview and render

```
npm run dev                  # Remotion Studio
npm run check                # stills at each cue and just after, in Scratch/promo/check/
npm run video -- 10 14       # a small draft of a time range, promo-draft.mp4
npm run video                # promo.mp4 and promo.srt, voice at -16 LUFS
npm run store                # the five store screenshots
```

The story (row changes, pop-ups, camera) is in `src/story.ts`. The end card icon is `public/icon.svg`: replace that one file to change it.

## GIFs

At the repo root: `npm run media -- hero` (or `menu`, `menu-light`, `themes`). Every GIF render, and `npm run media -- check` on its own, fails if anything is highlighted where the cursor is not (a submenu's parent excepted).

## Licence

Remotion is free for individuals and for companies of up to 3 people. Larger companies need a paid licence: see https://www.remotion.dev/license.
