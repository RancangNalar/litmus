// Colors open workspace file tab headers to match File Explorer rows.
import { FileView } from "obsidian";
import type { App, WorkspaceLeaf } from "obsidian";
import { ColorReader, Painter } from "./explorer.ts";
import type { RowStyle } from "./resolve.ts";
import { tabFilePath } from "./tabs-logic.ts";

type TabLeaf = WorkspaceLeaf & { tabHeaderEl?: HTMLElement };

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
        this.painted.add(el);
      });
    }

    for (const el of [...this.painted]) {
      if (seen.has(el)) continue;
      el.classList.remove("litmus-tab");
      new Painter(el).paint(el, null, { icon: false });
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
    for (const el of this.painted) {
      el.classList.remove("litmus-tab");
      new Painter(el).paint(el, null, { icon: false });
    }
    this.painted.clear();
    for (const reader of this.readers.values()) reader.done();
    this.readers.clear();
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
