// Bundles a page script with the real plugin sources, swapping only `obsidian` for the stub.
import esbuild from "esbuild";
import { fileURLToPath } from "node:url";

const stub = fileURLToPath(new URL("./obsidian-stub.js", import.meta.url));

export async function bundle(entry) {
  const result = await esbuild.build({
    entryPoints: [fileURLToPath(entry)],
    bundle: true,
    write: false,
    format: "iife",
    target: "es2022",
    plugins: [
      {
        name: "obsidian-stub",
        setup(build) {
          build.onResolve({ filter: /^obsidian$/ }, () => ({ path: stub }));
        },
      },
    ],
  });
  return result.outputFiles[0].text;
}
