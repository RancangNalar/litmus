// Filename and path glob rules for automatic base colors. Pure: no `obsidian` import.
import { resolveColorToken } from "./data.ts";
import type { BaseRule, Color, PaletteColor } from "./data.ts";

function escapeRegExp(ch: string): string {
  return /[.*+?^${}()|[\]\\]/.test(ch) ? `\\${ch}` : ch;
}

// Converts a simple glob (`**/`, `**`, `*`, `?`) to a case-insensitive regex.
function compileGlob(pattern: string): RegExp {
  let out = "^";
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === "*") {
      if (pattern[i + 1] === "*") {
        if (pattern[i + 2] === "/") {
          out += "(?:.*/)?";
          i += 2;
        } else {
          out += ".*";
          i += 1;
        }
      } else {
        out += "[^/]*";
      }
    } else if (ch === "?") {
      out += "[^/]";
    } else {
      out += escapeRegExp(ch);
    }
  }
  return new RegExp(out + "$", "i");
}

// Matches a vault path against a glob pattern (case-insensitive).
// Patterns without `/` match the basename at any depth (e.g. `Archive`, `*_draft.md`).
// Patterns with `/` match the full path (e.g. `Clients/*`, `**/Archive`).
export function matchPathPattern(pattern: string, path: string): boolean {
  const cleanPattern = pattern.trim().replace(/^\/+|\/+$/g, "");
  if (!cleanPattern) return false;
  const cleanPath = path.trim().replace(/^\/+|\/+$/g, "");
  if (!cleanPath) return false;
  const subject = cleanPattern.includes("/")
    ? cleanPath
    : cleanPath.slice(cleanPath.lastIndexOf("/") + 1);
  return compileGlob(cleanPattern).test(subject);
}

/** Returns the first matching rule whose color resolves cleanly, or null. */
export function matchBaseRule(
  path: string,
  isFolder: boolean,
  rules: readonly BaseRule[],
  palette: readonly PaletteColor[] = [],
): { color: Color; rawColor: Color; pattern: string } | null {
  for (const rule of rules) {
    if (rule.target === "folder" && !isFolder) continue;
    if (rule.target === "file" && isFolder) continue;
    if (!matchPathPattern(rule.pattern, path)) continue;
    const color = resolveColorToken(rule.color, palette);
    if (!color) continue;
    return { color, rawColor: rule.color, pattern: rule.pattern.trim() };
  }
  return null;
}
