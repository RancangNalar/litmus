// Colors open workspace file tab headers to match File Explorer rows.
import { FileView } from "obsidian";
import type { App, WorkspaceLeaf } from "obsidian";
import { over, rgb } from "./contrast.ts";
import { ColorReader, Painter } from "./explorer.ts";
import type { RowStyle } from "./resolve.ts";
import { tabFilePath } from "./tabs-logic.ts";

type TabLeaf = WorkspaceLeaf & { tabHeaderEl?: HTMLElement };

function syncTabBadge(tabEl: HTMLElement, badge: string): void {
  const inner = tabEl.querySelector<HTMLElement>(":scope > .workspace-tab-header-inner");
  const existing = inner?.querySelector<HTMLElement>(":scope > .litmus-tab-badge") ?? null;
  if (!inner || !badge) {
    existing?.remove();
    return;
  }
  if (existing) {
    if (existing.textContent !== badge) existing.textContent = badge;
    return;
  }
  const el = tabEl.ownerDocument.createElement("span");
  el.className = "litmus-tab-badge";
  el.textContent = badge;
  const close = inner.querySelector(":scope > .workspace-tab-header-inner-close-button");
  if (close) inner.insertBefore(el, close);
  else inner.appendChild(el);
}

export class Tabs {
  private app: App;
  private enabled: () => boolean;
  private styleFor: (path: string) => RowStyle | null;
  private readers = new Map<Document, ColorReader>();
  private painted = new Set<HTMLElement>();

  constructor(app: App, enabled: () => boolean, styleFor: (path: string) => RowStyle | null) {
    this.app = app;
    this.enabled = enabled;
    this.styleFor = styleFor;
  }

  restyle(): void {
    for (const reader of this.readers.values()) reader.reset();
    this.refreshAll();
  }

  refreshAll(): void {
    const seen = new Set<HTMLElement>();
    const activeDocs = new Set<Document>();

    if (this.enabled()) {
      this.app.workspace.iterateAllLeaves((leaf) => {
        const el = (leaf as TabLeaf).tabHeaderEl;
        if (!el || el.nodeType !== 1) return;
        const viewFile = leaf.view instanceof FileView ? leaf.view.file?.path : null;
        const path = tabFilePath(viewFile, leaf.getViewState().state);
        if (!path) return;
        const style = this.styleFor(path);
        if (!style) return;

        const doc = el.ownerDocument;
        activeDocs.add(doc);
        const reader = this.readerFor(doc, el);
        seen.add(el);
        el.classList.add("litmus-tab");
        new Painter(el, reader).paint(el, style, { icon: false });
        // Match Obsidian's active tab curved ears (::before / ::after box-shadow) to the exact gradient ends.
        if (style.fill === "background" && (style.left !== null || style.right !== null)) {
          const baseBg = reader.read("var(--tab-background-active)");
          const endColor = (css: string | null) => {
            if (!css) return rgb(baseBg);
            return rgb(style.strength === "bold" ? reader.read(css) : over(reader.read(css), baseBg, style.tint / 100));
          };
          el.style.setProperty("--litmus-tab-ear-left", endColor(el.style.getPropertyValue("--litmus-left") || style.left));
          el.style.setProperty("--litmus-tab-ear-right", endColor(el.style.getPropertyValue("--litmus-right") || style.right));
        } else {
          el.style.removeProperty("--litmus-tab-ear-left");
          el.style.removeProperty("--litmus-tab-ear-right");
        }
        syncTabBadge(el, style.badge);
        this.painted.add(el);
      });
    }

    for (const el of [...this.painted]) {
      if (seen.has(el)) continue;
      this.clearTab(el);
      this.painted.delete(el);
    }

    for (const [doc, reader] of this.readers) {
      if (!activeDocs.has(doc)) {
        reader.done();
        this.readers.delete(doc);
      }
    }
  }

  refreshPath(): void {
    this.refreshAll();
  }

  destroy(): void {
    for (const el of this.painted) this.clearTab(el);
    this.painted.clear();
    for (const reader of this.readers.values()) reader.done();
    this.readers.clear();
  }

  private clearTab(el: HTMLElement): void {
    el.classList.remove("litmus-tab");
    el.style.removeProperty("--litmus-tab-ear-left");
    el.style.removeProperty("--litmus-tab-ear-right");
    syncTabBadge(el, "");
    new Painter(el).paint(el, null, { icon: false });
  }

  private readerFor(doc: Document, anchor: HTMLElement): ColorReader {
    let reader = this.readers.get(doc);
    if (!reader) {
      const host = anchor.closest<HTMLElement>(".workspace-tab-header-container") ?? doc.body;
      reader = new ColorReader(host);
      this.readers.set(doc, reader);
    }
    return reader;
  }
}
