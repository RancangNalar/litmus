// Chooses the automatic icon for a row. Pure: no `obsidian` import.

const WORDS: [icon: string, words: string[]][] = [
  ["list-checks", ["task", "todo"]],
  ["eye", ["review"]],
  ["users", ["meeting"]],
  ["lightbulb", ["idea"]],
  ["book-open", ["readme"]],
  ["archive", ["archive"]],
  ["layout-template", ["template"]],
  ["inbox", ["inbox"]],
  ["calendar", ["journal", "daily"]],
  ["bug", ["bug"]],
  ["map", ["plan", "roadmap"]],
];

const TYPES: [icon: string, extensions: string[]][] = [
  ["file-text", ["md"]],
  ["layout-dashboard", ["canvas"]],
  ["database", ["base"]],
  ["image", ["png", "jpg", "jpeg", "gif", "svg", "webp", "bmp", "avif"]],
  ["music", ["mp3", "wav", "m4a", "ogg", "flac", "3gp"]],
  ["video", ["mp4", "webm", "mov", "mkv", "ogv"]],
  ["book-text", ["pdf"]],
];

/** Whole words only, allowing a simple plural. */
const isWord = (token: string, word: string) => token === word || token === `${word}s` || token === `${word}es`;

/** The icon for a word in the name (or a leading date), or null. */
export function nameIcon(name: string): string | null {
  const tokens = name.toLowerCase().split(/[^\p{L}\p{N}]+/u);
  const found = WORDS.find(([, words]) => words.some((w) => tokens.some((t) => isWord(t, w))));
  if (found) return found[0];
  return /^\d{4}-\d{2}-\d{2}(?!\d)/.test(name) ? "calendar" : null;
}

/** First known icon of: the value entry's, a word in the name, the file type. */
export function pickIcon(
  path: string,
  isFolder: boolean,
  entryIcon: string,
  known: (id: string) => boolean,
): string | null {
  const full = path.slice(path.lastIndexOf("/") + 1);
  const dot = isFolder ? -1 : full.lastIndexOf(".");
  const name = dot > 0 ? full.slice(0, dot) : full;
  const extension = dot > 0 ? full.slice(dot + 1).toLowerCase() : "";
  const type = isFolder ? "folder" : (TYPES.find(([, list]) => list.includes(extension))?.[0] ?? "file");
  return [entryIcon.trim(), nameIcon(name), type].find((id): id is string => !!id && known(id)) ?? null;
}
