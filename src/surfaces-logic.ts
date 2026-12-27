// Resolves vault file paths for Quick Switcher and Search DOM rows. Pure: no `obsidian` import.

/** Resolves a Quick Switcher suggestion to an existing vault path, or null for non-file modals. */
export function resolveSuggestionPath(
  title: string,
  note: string,
  exists: (path: string) => boolean,
): string | null {
  const cleanTitle = title.trim();
  if (!cleanTitle) return null;
  const cleanNote = note.trim().replace(/^\/+|\/+$/g, "");
  const candidates = cleanNote
    ? [`${cleanNote}/${cleanTitle}.md`, `${cleanNote}/${cleanTitle}`]
    : [`${cleanTitle}.md`, cleanTitle];
  if (!cleanTitle.endsWith(".md")) candidates.push(`${cleanTitle}.md`);
  for (const path of candidates) {
    if (exists(path)) return path;
  }
  return null;
}

/** Resolves a Search result file header to an existing vault path. */
export function resolveSearchPath(label: string, exists: (path: string) => boolean): string | null {
  const clean = label.trim().replace(/^\/+/, "");
  if (!clean) return null;
  if (exists(clean)) return clean;
  if (!clean.endsWith(".md") && exists(`${clean}.md`)) return `${clean}.md`;
  return null;
}
