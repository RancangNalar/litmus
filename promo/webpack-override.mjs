// The plugin's source runs in the video unchanged: only `obsidian` is swapped for the small stub.
import path from "node:path";

export const webpackOverride = (config) => ({
  ...config,
  resolve: {
    ...config.resolve,
    alias: {
      ...config.resolve?.alias,
      // Remotion runs this from the promo folder.
      obsidian: path.resolve(process.cwd(), "../scripts/lib/obsidian-stub.js"),
    },
  },
});
