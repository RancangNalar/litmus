import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { matchBookmarkTree } from "../src/bookmarks.ts";
import type { BookmarkItem, BookmarkNode } from "../src/bookmarks.ts";
import { defaultSettings, normalizeSettings } from "../src/data.ts";

function node(self: string, collapsed = false, children: BookmarkNode<string>[] = []): BookmarkNode<string> {
  return { self, collapsed, children };
}

describe("bookmarks positional matching", () => {
  test("matches flat files and folders and ignores non-file items", () => {
    const items: BookmarkItem[] = [
      { type: "file", path: "Studio/Brief.md" },
      { type: "search" },
      { type: "folder", path: "Personal" },
      { type: "url" },
    ];
    const nodes = [node("n1"), node("n2"), node("n3"), node("n4")];
    const matched = matchBookmarkTree(items, nodes);
    assert.deepEqual([...matched.entries()], [
      ["n1", "Studio/Brief.md"],
      ["n3", "Personal"],
    ]);
  });

  test("handles nested groups and skips collapsed group children while keeping siblings", () => {
    const items: BookmarkItem[] = [
      {
        type: "group",
        items: [
          { type: "file", path: "Studio/Tasks.md" },
          {
            type: "group",
            items: [{ type: "file", path: "Studio/Nested.md" }],
          },
        ],
      },
      { type: "file", path: "Personal/Brief.md" },
    ];
    const nodes = [
      node("g1", false, [node("f1"), node("g2", true, [])]),
      node("f2"),
    ];
    const matched = matchBookmarkTree(items, nodes);
    assert.deepEqual([...matched.entries()], [
      ["f1", "Studio/Tasks.md"],
      ["f2", "Personal/Brief.md"],
    ]);
  });

  test("fails safely when DOM length does not match bookmark list length", () => {
    const items: BookmarkItem[] = [
      { type: "file", path: "A.md" },
      { type: "file", path: "B.md" },
    ];
    const nodes = [node("only-one")];
    assert.equal(matchBookmarkTree(items, nodes).size, 0);
  });

  test("fails safely inside a mismatched group without breaking valid siblings", () => {
    const items: BookmarkItem[] = [
      {
        type: "group",
        items: [
          { type: "file", path: "InsideA.md" },
          { type: "file", path: "InsideB.md" },
        ],
      },
      { type: "file", path: "Outside.md" },
    ];
    const nodes = [
      node("g1", false, [node("only-one")]),
      node("outside"),
    ];
    const matched = matchBookmarkTree(items, nodes);
    assert.deepEqual([...matched.entries()], [["outside", "Outside.md"]]);
  });

  test("colorBookmarks defaults to true and normalizes safely", () => {
    assert.equal(defaultSettings().colorBookmarks, true);
    assert.equal(normalizeSettings({ colorBookmarks: false }).colorBookmarks, false);
    assert.equal(normalizeSettings({ colorBookmarks: "yes" }).colorBookmarks, true);
  });
});
