import esbuild from "esbuild";
import { builtinModules } from "node:module";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const production = process.argv[2] === "production";

// Builds are copied into the demo vault. To deploy elsewhere, put
// `OBSIDIAN_PLUGIN_DIR=<vault>/.obsidian/plugins/litmus` in .env.local or the environment.
function deployDir() {
  if (process.env.OBSIDIAN_PLUGIN_DIR) return process.env.OBSIDIAN_PLUGIN_DIR;
  const line = existsSync(".env.local")
    ? readFileSync(".env.local", "utf8").split(/\r?\n/).find((l) => l.startsWith("OBSIDIAN_PLUGIN_DIR="))
    : undefined;
  return line?.slice("OBSIDIAN_PLUGIN_DIR=".length).trim() || "demo-vault/.obsidian/plugins/litmus";
}

const deployPlugin = {
  name: "deploy-to-vault",
  setup(build) {
    build.onEnd((result) => {
      if (result.errors.length) return;
      const dir = deployDir();
      mkdirSync(dir, { recursive: true });
      for (const f of ["main.js", "manifest.json", "styles.css"]) copyFileSync(f, join(dir, f));
      console.log(`deployed to ${dir}`);
    });
  },
};

const context = await esbuild.context({
  entryPoints: ["src/main.ts"],
  bundle: true,
  external: ["obsidian", "electron", "@codemirror/*", "@lezer/*", ...builtinModules],
  format: "cjs",
  target: "es2018",
  logLevel: "info",
  sourcemap: production ? false : "inline",
  minify: production,
  treeShaking: true,
  outfile: "main.js",
  plugins: [deployPlugin],
});

if (production) {
  await context.rebuild();
  process.exit(0);
} else {
  await context.watch();
}
