// Watches and colors Obsidian's Bookmarks pane.
import type { App, EventRef } from "obsidian";
import { matchBookmarkTree } from "./bookmarks.ts";
import type { BookmarkItem, BookmarkNode } from "./bookmarks.ts";
import { ColorReader, Painter } from "./explorer.ts";
import type { RowStyle } from "./resolve.ts";

interface BookmarksInstance {
  items?: BookmarkItem[];
  on?: (name: string, cb: () => void) => EventRef;
  offref?: (ref: EventRef) => void;
}

interface InternalBookmarksApp {
  internalPlugins?: {
    plugins?: {
      bookmarks?: { enabled?: boolean; instance?: BookmarksInstance };
    };
  };
}

interface Watch {
  observer: MutationObserver;
  colors: ColorReader;
  frame: { win: Window; id: number } | null;
}

function getBookmarksInstance(app: App): BookmarksInstance | null {
  const internal = (app as unknown as InternalBookmarksApp).internalPlugins?.plugins?.bookmarks;
  if (!internal || internal.enabled === false || !internal.instance) return null;
  return internal.instance;
}

function directChildrenByClass(parent: Element, cls: string): HTMLElement[] {
  const result: HTMLElement[] = [];
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (child.nodeType === 1 && child.classList.contains(cls)) result.push(child as HTMLElement);
  }
  return result;
}

function firstDirectChildByClass(parent: Element, cls: string): HTMLElement | null {
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (child.nodeType === 1 && child.classList.contains(cls)) return child as HTMLElement;
  }
  return null;
}

function buildNodes(container: Element): BookmarkNode<HTMLElement>[] {
  const nodes: BookmarkNode<HTMLElement>[] = [];
  for (const itemEl of directChildrenByClass(container, "tree-item")) {
    const self = firstDirectChildByClass(itemEl, "tree-item-self");
    if (!self) continue;
    const childrenEl = firstDirectChildByClass(itemEl, "tree-item-children");
    nodes.push({
      self,
      collapsed: itemEl.classList.contains("is-collapsed"),
      children: childrenEl ? buildNodes(childrenEl) : [],
    });
  }
  return nodes;
}

function readDomTree(root: HTMLElement): BookmarkNode<HTMLElement>[] {
  const queue: Element[] = [root];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const nodes = buildNodes(current);
    if (nodes.length > 0) return nodes;
    for (let i = 0; i < current.children.length; i++) {
      queue.push(current.children[i]);
    }
  }
  return [];
}

export class Bookmarks {
  private app: App;
  private enabled: () => boolean;
  private styleFor: (path: string) => RowStyle | null;
  private watches = new Map<HTMLElement, Watch>();
  private painted = new Set<HTMLElement>();
  private eventRef: { instance: BookmarksInstance; ref: EventRef } | null = null;

  constructor(app: App, enabled: () => boolean, styleFor: (path: string) => RowStyle | null) {
    this.app = app;
    this.enabled = enabled;
    this.styleFor = styleFor;
  }

  sync(): void {
    this.ensureEvent();
    const roots = new Set(
      this.app.workspace.getLeavesOfType("bookmarks").map((leaf) => {
        return leaf.view.containerEl.parentElement ?? leaf.view.containerEl;
      }),
    );
    for (const [root, watch] of this.watches) {
      this.cancel(watch);
      if (!roots.has(root)) {
        watch.observer.disconnect();
        this.watches.delete(root);
      }
    }
    for (const root of roots) {
      if (!this.watches.has(root)) this.watch(root);
    }
    this.restyle();
  }

  restyle(): void {
    for (const watch of this.watches.values()) watch.colors.reset();
    this.refreshAll();
  }

  refreshAll(): void {
    for (const [root, watch] of this.watches) this.schedule(root, watch);
  }

  refreshPath(): void {
    this.refreshAll();
  }

  destroy(): void {
    if (this.eventRef) {
      this.eventRef.instance.offref?.(this.eventRef.ref);
      this.eventRef = null;
    }
    for (const watch of this.watches.values()) {
      watch.observer.disconnect();
      this.cancel(watch);
    }
    this.watches.clear();
    for (const row of this.painted) {
      row.classList.remove("litmus-bookmark");
      new Painter(row).paint(row, null, { icon: false });
    }
    this.painted.clear();
  }

  private ensureEvent(): void {
    const instance = getBookmarksInstance(this.app);
    if (this.eventRef?.instance === instance) return;
    if (this.eventRef) {
      this.eventRef.instance.offref?.(this.eventRef.ref);
      this.eventRef = null;
    }
    if (instance?.on) {
      const ref = instance.on("changed", () => this.refreshAll());
      this.eventRef = { instance, ref };
    }
  }

  private watch(root: HTMLElement): void {
    const watch: Watch = {
      observer: new MutationObserver(() => this.schedule(root, watch)),
      colors: new ColorReader(root),
      frame: null,
    };
    watch.observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class"],
    });
    this.watches.set(root, watch);
  }

  private schedule(root: HTMLElement, watch: Watch): void {
    if (watch.frame) return;
    const win = root.ownerDocument.defaultView ?? window;
    const id = win.requestAnimationFrame(() => {
      watch.frame = null;
      this.paint(root, watch);
    });
    watch.frame = { win, id };
  }

  private cancel(watch: Watch): void {
    watch.frame?.win.cancelAnimationFrame(watch.frame.id);
    watch.frame = null;
  }

  private paint(root: HTMLElement, watch: Watch): void {
    const painter = new Painter(root, watch.colors);
    const seen = new Set<HTMLElement>();

    if (this.enabled()) {
      const instance = getBookmarksInstance(this.app);
      const items = instance?.items;
      if (Array.isArray(items)) {
        const nodes = readDomTree(root);
        const matches = matchBookmarkTree(items, nodes);
        for (const [el, path] of matches) {
          const style = this.styleFor(path);
          if (!style) continue;
          seen.add(el);
          el.classList.add("litmus-bookmark");
          painter.paint(el, style, { icon: false });
          this.painted.add(el);
        }
      }
    }

    for (const el of [...this.painted]) {
      if (seen.has(el)) continue;
      if (!root.contains(el) && el.isConnected) continue;
      el.classList.remove("litmus-bookmark");
      painter.paint(el, null, { icon: false });
      this.painted.delete(el);
    }
    painter.done();
  }
}
