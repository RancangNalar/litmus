// The only file that touches File Explorer DOM.
import { setIcon } from "obsidian";
import type { App } from "obsidian";
import { BLACK, over, readable, readablePair, rgb, textOn } from "./contrast.ts";
import type { Rgba } from "./contrast.ts";
import { indentOffset } from "./paths.ts";
import type { RowStyle } from "./resolve.ts";

const ROWS = ".nav-file-title[data-path], .nav-folder-title[data-path]";
const CONTENT = ":scope > .nav-file-title-content, :scope > .nav-folder-title-content";
/** How solid a bold background is. */
const BOLD_OPACITY = 0.9;
/** The share of the color, against the theme's text color, in a soft text fill. */
const SOFT_TEXT = 0.65;

/**
 * Turns CSS colors (theme variables, blends) into numbers, beside one pane and in its own window.
 * Answers are kept until `reset`, because reading a computed style forces the page to restyle.
 */
export class ColorReader {
  private pane: HTMLElement;
  private probe: HTMLElement | null = null;
  private context: CanvasRenderingContext2D | null = null;
  private cache = new Map<string, Rgba>();
  private paneColor: Rgba | null = null;

  constructor(pane: HTMLElement) {
    this.pane = pane;
  }

  get background(): Rgba {
    return (this.paneColor ??= this.paneBackground());
  }

  read(css: string): Rgba {
    let color = this.cache.get(css);
    if (!color) {
      const doc = this.pane.ownerDocument;
      // Beside the pane: sees colors a theme sets for the sidebar only, yet is not observed, so it cannot retrigger a paint.
      this.probe ??= (this.pane.parentElement ?? doc.body).createSpan({ cls: "litmus-probe" });
      this.probe.style.color = css;
      color = this.pixel(doc.defaultView?.getComputedStyle(this.probe).color ?? "");
      this.cache.set(css, color);
    }
    return color;
  }

  /** Call after anything that can change what the theme's colors look like. */
  reset(): void {
    this.cache.clear();
    this.paneColor = null;
    this.context = null;
  }

  done(): void {
    this.probe?.remove();
    this.probe = null;
  }

  private pixel(css: string): Rgba {
    this.context ??= createEl("canvas").getContext("2d", { willReadFrequently: true });
    const context = this.context;
    if (!context) return BLACK;
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = css;
    context.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
    return { r, g, b, a: a / 255 };
  }

  private paneBackground(): Rgba {
    const win = this.pane.ownerDocument.defaultView;
    for (let el: HTMLElement | null = this.pane; el && win; el = el.parentElement) {
      const color = this.pixel(win.getComputedStyle(el).backgroundColor);
      if (color.a > 0.99) return color;
    }
    return this.read("var(--background-secondary)");
  }
}

export interface PaintOptions {
  /** Whether to draw Litmus automatic icons. False for Bookmarks and Tabs. */
  icon?: boolean;
  /** Positive pixel indent offset for File Explorer rows, or null when disabled. */
  indent?: number | null;
}

/** Writes Litmus styles to rows. Touches the DOM only where something differs. */
export class Painter {
  private reader: ColorReader;

  constructor(pane: HTMLElement, reader = new ColorReader(pane)) {
    this.reader = reader;
  }

  /** `null` removes everything Litmus added. */
  paint(row: HTMLElement, style: RowStyle | null, options: PaintOptions = {}): void {
    const showIcon = options.icon !== false;
    const indent = options.indent ?? null;
    const colored = style !== null && (style.left !== null || style.right !== null);
    const bold = colored && style.strength === "bold";
    let left = style?.left ?? null;
    let right = style?.right ?? null;
    let text: string | null = null;
    if (bold && style.fill === "background") {
      const reader = this.reader;
      const solid = (css: string | null) =>
        css ? over(reader.read(css), reader.background, BOLD_OPACITY) : reader.background;
      const [from, to] = [solid(left), solid(right)];
      [left, right, text] = [rgb(from), rgb(to), rgb(textOn(from, to))];
    } else if (colored && style.fill === "text") {
      const { background } = this.reader;
      const normal = over(this.reader.read("var(--text-normal)"), background);
      const name = (css: string) => {
        const color = over(this.reader.read(css), background);
        return bold ? color : over(color, normal, SOFT_TEXT);
      };
      if (left && right) {
        [left, right] = readablePair(name(left), name(right), normal, background).map(rgb);
      } else {
        const one = (css: string | null) => css && rgb(readable(name(css), normal, background));
        [left, right] = [one(left), one(right)];
      }
    }

    const toggle = (name: string, on: boolean) => row.classList.toggle(name, on);
    toggle("litmus-row", style !== null);
    toggle("litmus-bg", colored && style.fill === "background");
    toggle("litmus-top", colored && style.fill === "top");
    toggle("litmus-bottom", colored && style.fill === "bottom");
    toggle("litmus-text", colored && style.fill === "text");
    toggle("litmus-bold", bold);
    toggle("litmus-indented", colored && style.fill !== "text" && indent !== null);

    const variable = (name: string, value: string | null) => {
      if (row.style.getPropertyValue(name) === (value ?? "")) return;
      if (value) row.style.setProperty(name, value);
      else row.style.removeProperty(name);
    };
    variable("--litmus-left", left);
    variable("--litmus-right", right);
    variable("--litmus-on", text);
    variable("--litmus-tint", colored ? `${style.tint}%` : null);
    variable("--litmus-icon", style?.iconColor ?? null);
    variable("--litmus-indent", colored && style.fill !== "text" && indent !== null && indent > 0 ? `${indent}px` : null);

    const badge = style?.badge || null;
    if (row.getAttribute("data-litmus-badge") !== badge) {
      if (badge) row.setAttribute("data-litmus-badge", badge);
      else row.removeAttribute("data-litmus-badge");
    }
    this.icon(row, showIcon ? (style?.icon ?? null) : null);
  }

  done(): void {
    this.reader.done();
  }

  private icon(row: HTMLElement, id: string | null): void {
    const old = row.querySelector<HTMLElement>(":scope > .litmus-icon");
    const content = row.querySelector<HTMLElement>(CONTENT);
    // "Somewhere before the name" is enough: insisting on adjacency could fight another plugin.
    const inPlace = old && content && old.compareDocumentPosition(content) & Node.DOCUMENT_POSITION_FOLLOWING;
    if (inPlace && old.getAttribute("data-litmus-icon") === id) return;
    old?.remove();
    if (!id || !content) return;
    // Built outside the row: a failed icon must not touch it, or the observer would repaint forever.
    const icon = createSpan({ cls: "litmus-icon", attr: { "data-litmus-icon": id, "aria-hidden": "true" } });
    setIcon(icon, id);
    // An unknown id draws nothing: leave the row without an icon.
    if (icon.firstElementChild) row.insertBefore(icon, content);
  }
}

interface Watch {
  observer: MutationObserver;
  colors: ColorReader;
  /** The pending animation frame, and the window it was requested from. */
  frame: { win: Window; id: number } | null;
}

export class Explorer {
  private app: App;
  private styleFor: (path: string) => RowStyle | null;
  private isIndented: () => boolean;
  private hasRails: () => boolean;
  private watches = new Map<HTMLElement, Watch>();
  /** Every row carrying our styles, including ones Obsidian has unmounted. */
  private painted = new Set<HTMLElement>();
  /** Folders carrying a colored subtree indent rail. */
  private paintedRails = new Set<HTMLElement>();
  /** Tracks last seen inline indent per row so style mutations from Litmus itself never loop. */
  private indents = new WeakMap<HTMLElement, number>();

  constructor(
    app: App,
    styleFor: (path: string) => RowStyle | null,
    isIndented: () => boolean = () => true,
    hasRails: () => boolean = () => true,
  ) {
    this.app = app;
    this.styleFor = styleFor;
    this.isIndented = isIndented;
    this.hasRails = hasRails;
  }

  /** Watches explorers that appeared, forgets ones that closed, and redraws. */
  sync(): void {
    const roots = new Set(
      this.app.workspace.getLeavesOfType("file-explorer").map((leaf) => {
        // The parent survives when a deferred view is swapped for the real one.
        return leaf.view.containerEl.parentElement ?? leaf.view.containerEl;
      }),
    );
    for (const [root, watch] of this.watches) {
      // A frame requested from a window that has since closed would never run.
      this.cancel(watch);
      if (!roots.has(root)) {
        watch.observer.disconnect();
        this.watches.delete(root);
      }
    }
    for (const root of roots) {
      if (!this.watches.has(root)) this.watch(root);
    }
    // A pane may have moved somewhere the theme colors it differently.
    this.restyle();
  }

  /** Redraws after the theme's colors may have changed. */
  restyle(): void {
    for (const watch of this.watches.values()) watch.colors.reset();
    this.refreshAll();
  }

  refreshAll(): void {
    for (const [root, watch] of this.watches) this.schedule(root, watch);
  }

  refreshPath(paths: string[]): void {
    const wanted = new Set(paths);
    for (const [root, watch] of this.watches) this.paint(root, watch, wanted);
  }

  destroy(): void {
    for (const watch of this.watches.values()) {
      watch.observer.disconnect();
      this.cancel(watch);
    }
    this.watches.clear();
    for (const row of this.painted) new Painter(row).paint(row, null);
    this.painted.clear();
    for (const folder of this.paintedRails) {
      folder.classList.remove("litmus-rail");
      folder.style.removeProperty("--litmus-rail");
    }
    this.paintedRails.clear();
  }

  private watch(root: HTMLElement): void {
    const watch: Watch = {
      observer: new MutationObserver((records) => {
        const relevant = records.some((r) => {
          if (r.type !== "attributes" || r.attributeName !== "style") return true;
          const el = r.target;
          if (el.nodeType !== 1) return false;
          const row = el as HTMLElement;
          if (!row.matches(ROWS)) return false;
          const next = indentOffset(row.style.marginInlineStart, row.style.marginLeft);
          return next !== (this.indents.get(row) ?? 0);
        });
        if (relevant) this.schedule(root, watch);
      }),
      colors: new ColorReader(root),
      frame: null,
    };
    // Only adding/removing an icon or an indent change can retrigger this. Self-written --litmus-* vars are ignored.
    watch.observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-path", "style"],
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

  private paint(root: HTMLElement, watch: Watch, only?: Set<string>): void {
    const painter = new Painter(root, watch.colors);
    root.querySelectorAll<HTMLElement>(ROWS).forEach((row) => {
      const path = row.getAttribute("data-path") ?? "";
      if (only && !only.has(path)) return;
      const style = this.styleFor(path);
      // Leave rows we never touched alone.
      if (!style && !this.painted.has(row)) return;
      const rawIndent = indentOffset(row.style.marginInlineStart, row.style.marginLeft);
      this.indents.set(row, rawIndent);
      const indent = style && this.isIndented() ? rawIndent : null;
      painter.paint(row, style, { indent });
      if (style) this.painted.add(row);
      else this.painted.delete(row);

      if (row.classList.contains("nav-folder-title")) {
        const folder = row.parentElement;
        if (folder && folder.classList.contains("nav-folder")) {
          const rail = this.hasRails() ? (style?.railColor ?? null) : null;
          if (rail) {
            folder.classList.add("litmus-rail");
            if (folder.style.getPropertyValue("--litmus-rail") !== rail) {
              folder.style.setProperty("--litmus-rail", rail);
            }
            this.paintedRails.add(folder);
          } else if (this.paintedRails.has(folder)) {
            folder.classList.remove("litmus-rail");
            folder.style.removeProperty("--litmus-rail");
            this.paintedRails.delete(folder);
          }
        }
      }
    });
    painter.done();
  }
}
