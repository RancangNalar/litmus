// Colors Search results and Quick Switcher suggestions to match File Explorer rows.
import type { App } from "obsidian";
import { ColorReader, Painter } from "./explorer.ts";
import type { RowStyle } from "./resolve.ts";
import { resolveSearchPath, resolveSuggestionPath } from "./surfaces-logic.ts";

interface SearchDomResult {
  el?: HTMLElement;
}

interface SearchLeafView {
  dom?: {
    resultDomLookup?: Map<{ path?: string }, SearchDomResult>;
  };
}

interface Watch {
  observer: MutationObserver;
  colors: ColorReader;
  frame: { win: Window; id: number } | null;
}

export class Surfaces {
  private app: App;
  private searchEnabled: () => boolean;
  private switcherEnabled: () => boolean;
  private styleFor: (path: string) => RowStyle | null;
  private exists: (path: string) => boolean;
  private searchWatches = new Map<HTMLElement, Watch>();
  private docObservers = new Map<Document, MutationObserver>();
  private modalWatches = new Map<HTMLElement, Watch>();
  private painted = new Set<HTMLElement>();

  constructor(
    app: App,
    searchEnabled: () => boolean,
    switcherEnabled: () => boolean,
    styleFor: (path: string) => RowStyle | null,
    exists: (path: string) => boolean,
  ) {
    this.app = app;
    this.searchEnabled = searchEnabled;
    this.switcherEnabled = switcherEnabled;
    this.styleFor = styleFor;
    this.exists = exists;
  }

  sync(): void {
    this.ensureDocumentObservers();
    const roots = new Set(
      this.app.workspace.getLeavesOfType("search").map((leaf) => {
        return leaf.view.containerEl.parentElement ?? leaf.view.containerEl;
      }),
    );
    for (const [root, watch] of this.searchWatches) {
      this.cancel(watch);
      if (!roots.has(root)) {
        watch.observer.disconnect();
        this.searchWatches.delete(root);
      }
    }
    for (const root of roots) {
      if (!this.searchWatches.has(root)) this.watchSearch(root);
    }
    this.restyle();
  }

  restyle(): void {
    for (const watch of this.searchWatches.values()) watch.colors.reset();
    for (const watch of this.modalWatches.values()) watch.colors.reset();
    this.refreshAll();
  }

  refreshAll(): void {
    for (const [root, watch] of this.searchWatches) this.schedule(root, watch, () => this.paintSearch(root, watch));
    for (const [modal, watch] of this.modalWatches) this.schedule(modal, watch, () => this.paintModal(modal, watch));
  }

  refreshPath(): void {
    this.refreshAll();
  }

  destroy(): void {
    for (const observer of this.docObservers.values()) observer.disconnect();
    this.docObservers.clear();
    for (const watch of this.searchWatches.values()) {
      watch.observer.disconnect();
      this.cancel(watch);
    }
    this.searchWatches.clear();
    for (const watch of this.modalWatches.values()) {
      watch.observer.disconnect();
      this.cancel(watch);
    }
    this.modalWatches.clear();
    for (const el of this.painted) {
      el.classList.remove("litmus-search", "litmus-suggestion");
      new Painter(el).paint(el, null, { icon: false });
    }
    this.painted.clear();
  }

  observeDocument(doc: Document): void {
    if (!doc.body || this.docObservers.has(doc)) return;
    // Observes direct children of body only: zero subtree overhead while idle.
    const observer = new MutationObserver(() => this.syncModals(doc));
    observer.observe(doc.body, { childList: true });
    this.docObservers.set(doc, observer);
    this.syncModals(doc);
  }

  unobserveDocument(doc: Document): void {
    const observer = this.docObservers.get(doc);
    if (observer) {
      observer.disconnect();
      this.docObservers.delete(doc);
    }
    for (const [prompt, watch] of this.modalWatches) {
      if (prompt.ownerDocument !== doc) continue;
      watch.observer.disconnect();
      this.cancel(watch);
      this.modalWatches.delete(prompt);
    }
  }

  private ensureDocumentObservers(): void {
    for (const doc of [...this.docObservers.keys()]) {
      if (!doc.defaultView) this.unobserveDocument(doc);
    }
    const workspaceDoc = this.app.workspace.containerEl?.ownerDocument;
    if (workspaceDoc) this.observeDocument(workspaceDoc);
    if (typeof activeDocument !== "undefined") this.observeDocument(activeDocument);
    this.app.workspace.iterateAllLeaves((leaf) => {
      const doc = leaf.view.containerEl?.ownerDocument;
      if (doc) this.observeDocument(doc);
    });
  }

  private syncModals(doc?: Document): void {
    const docs = doc ? [doc] : [...this.docObservers.keys()];
    for (const targetDoc of docs) {
      const active = new Set<HTMLElement>();
      if (this.switcherEnabled()) {
        targetDoc.querySelectorAll<HTMLElement>("body > .modal-container .prompt").forEach((prompt) => {
          active.add(prompt);
          if (!this.modalWatches.has(prompt)) this.watchModal(prompt);
        });
      }
      for (const [prompt, watch] of this.modalWatches) {
        if (prompt.ownerDocument !== targetDoc || active.has(prompt)) continue;
        watch.observer.disconnect();
        this.cancel(watch);
        this.modalWatches.delete(prompt);
      }
    }
  }

  private watchSearch(root: HTMLElement): void {
    const watch: Watch = {
      observer: new MutationObserver(() => this.schedule(root, watch, () => this.paintSearch(root, watch))),
      colors: new ColorReader(root),
      frame: null,
    };
    watch.observer.observe(root, { childList: true, subtree: true });
    this.searchWatches.set(root, watch);
  }

  private watchModal(prompt: HTMLElement): void {
    const watch: Watch = {
      observer: new MutationObserver(() => this.schedule(prompt, watch, () => this.paintModal(prompt, watch))),
      colors: new ColorReader(prompt),
      frame: null,
    };
    const results = prompt.querySelector(".prompt-results") ?? prompt;
    watch.observer.observe(results, { childList: true, subtree: true });
    this.modalWatches.set(prompt, watch);
    this.schedule(prompt, watch, () => this.paintModal(prompt, watch));
  }

  private schedule(root: HTMLElement, watch: Watch, run: () => void): void {
    if (watch.frame) return;
    const win = root.ownerDocument.defaultView ?? window;
    const id = win.requestAnimationFrame(() => {
      watch.frame = null;
      run();
    });
    watch.frame = { win, id };
  }

  private cancel(watch: Watch): void {
    watch.frame?.win.cancelAnimationFrame(watch.frame.id);
    watch.frame = null;
  }

  private paintSearch(root: HTMLElement, watch: Watch): void {
    const painter = new Painter(root, watch.colors);
    const seen = new Set<HTMLElement>();
    if (this.searchEnabled()) {
      const matched = new Set<HTMLElement>();
      // Prefer Obsidian's exact resultDomLookup (handles duplicate note names in different folders).
      for (const leaf of this.app.workspace.getLeavesOfType("search")) {
        const container = leaf.view.containerEl.parentElement ?? leaf.view.containerEl;
        if (container !== root) continue;
        const lookup = (leaf.view as unknown as SearchLeafView).dom?.resultDomLookup;
        if (!lookup || typeof lookup.forEach !== "function") continue;
        lookup.forEach((entry, file) => {
          const path = typeof file?.path === "string" ? file.path : "";
          if (!path || !entry?.el) return;
          const titleEl = entry.el.querySelector<HTMLElement>(".search-result-file-title");
          if (!titleEl) return;
          matched.add(titleEl);
          const style = this.styleFor(path);
          if (!style) return;
          seen.add(titleEl);
          titleEl.classList.add("litmus-search");
          painter.paint(titleEl, style, { icon: false });
          this.painted.add(titleEl);
        });
      }
      // Fallback for any row not in resultDomLookup (e.g. if Obsidian changes internal shape).
      root.querySelectorAll<HTMLElement>(".search-result-file-title").forEach((el) => {
        if (matched.has(el)) return;
        const raw = el.getAttribute("data-path") ?? el.querySelector(".tree-item-inner")?.textContent ?? "";
        const path = resolveSearchPath(raw, this.exists);
        if (!path) return;
        const style = this.styleFor(path);
        if (!style) return;
        seen.add(el);
        el.classList.add("litmus-search");
        painter.paint(el, style, { icon: false });
        this.painted.add(el);
      });
    }
    this.unpaintStale(root, "litmus-search", seen, painter);
    painter.done();
  }

  private paintModal(prompt: HTMLElement, watch: Watch): void {
    const painter = new Painter(prompt, watch.colors);
    const seen = new Set<HTMLElement>();
    if (this.switcherEnabled()) {
      prompt.querySelectorAll<HTMLElement>(".suggestion-item").forEach((el) => {
        const titleEl = el.querySelector(".suggestion-title");
        const title = (titleEl?.textContent ?? el.textContent ?? "").trim();
        const note = el.querySelector(".suggestion-note")?.textContent ?? "";
        const path = resolveSuggestionPath(title, note, this.exists);
        if (!path) return;
        const style = this.styleFor(path);
        if (!style) return;
        seen.add(el);
        el.classList.add("litmus-suggestion");
        painter.paint(el, style, { icon: false });
        this.painted.add(el);
      });
    }
    this.unpaintStale(prompt, "litmus-suggestion", seen, painter);
    painter.done();
  }

  private unpaintStale(root: HTMLElement, cls: string, seen: Set<HTMLElement>, painter: Painter): void {
    for (const el of [...this.painted]) {
      if (seen.has(el) || !el.classList.contains(cls)) continue;
      if (!root.contains(el) && el.isConnected) continue;
      el.classList.remove(cls);
      painter.paint(el, null, { icon: false });
      this.painted.delete(el);
    }
  }
}
