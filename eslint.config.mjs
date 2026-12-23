import obsidianmd from "eslint-plugin-obsidianmd";
import { defineConfig } from "eslint/config";

export default defineConfig([
  { ignores: ["node_modules/", "demo-vault/", "scripts/", "test/", "promo/", "Scratch/", "*.mjs", "*.js", "*.json"] },
  ...obsidianmd.configs.recommended,
  { files: ["src/**/*.ts"], languageOptions: { parserOptions: { project: "./tsconfig.json" } } },
]);
