import { Composition, Still, staticFile } from "remotion";
import "../../scripts/lib/obsidian.css";
import "../../styles.css";
import "../../scripts/media/page.css";
import "./video.css";
import { Video } from "./Video.tsx";
import { STORE } from "./Store.tsx";
import { FPS, makeTimeline, type Durations } from "./timeline.ts";
import { ROWS, camera, pops, rowChanges } from "./story.ts";

export function Root() {
  return (
    <>
      <Composition
        id="Promo"
        component={Video}
        width={1920}
        height={1080}
        fps={FPS}
        durationInFrames={1}
        defaultProps={{ durations: {} as Durations }}
        calculateMetadata={async () => {
          const durations: Durations = await (await fetch(staticFile("vo/durations.json"))).json();
          const timeline = makeTimeline(durations);
          // Read by the render script for subtitles and check stills.
          const changes = ROWS.flatMap((row, i) => rowChanges(row, i, timeline).filter((c) => c.patch.base || c.patch.status).map((c) => c.at));
          const words = [timeline.at("scene4", "red"), timeline.at("scene5", "if"), timeline.at("scene6", "litmus")];
          const cues = [...new Set([...pops(timeline).map((p) => p.from), ...camera(timeline).map((k) => k.at), ...changes, ...words])];
          return {
            durationInFrames: Math.round(timeline.end * FPS),
            props: { durations, captions: timeline.captions, cues: cues.sort((a, b) => a - b) },
          };
        }}
      />
      {STORE.map(([id, component]) => (
        <Still key={id} id={id} component={component} width={1200} height={800} />
      ))}
    </>
  );
}
