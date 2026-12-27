// Positional matching between Obsidian's Bookmarks items and DOM tree. Pure: no `obsidian` import.

export interface BookmarkItem {
  type?: string;
  path?: string;
  items?: BookmarkItem[];
}

export interface BookmarkNode<T> {
  self: T;
  collapsed: boolean;
  children: BookmarkNode<T>[];
}

/**
 * Matches bookmark items to DOM nodes by position at each tree level.
 * If a level's item count and DOM node count differ, that branch is skipped safely.
 */
export function matchBookmarkTree<T>(
  items: readonly BookmarkItem[],
  nodes: readonly BookmarkNode<T>[],
  out: Map<T, string> = new Map(),
): Map<T, string> {
  if (items.length !== nodes.length) return out;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const node = nodes[i];
    if ((item.type === "file" || item.type === "folder") && typeof item.path === "string" && item.path.length > 0) {
      out.set(node.self, item.path);
    } else if (item.type === "group" && Array.isArray(item.items) && !node.collapsed && node.children.length > 0) {
      matchBookmarkTree(item.items, node.children, out);
    }
  }
  return out;
}
