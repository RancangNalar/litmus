import { Modal, Setting } from "obsidian";
import type { App } from "obsidian";
import {
  FILLS,
  FILL_NAMES,
  PALETTE_PREFIX,
  SIGNAL_TYPES,
  STRENGTHS,
  STRENGTH_NAMES,
  THEME_COLORS,
  formatColorToken,
  isColor,
  isFill,
  isStrength,
} from "./data.ts";
import type { Appearance, Color, PaletteColor, Settings, SignalType } from "./data.ts";
import type { AppearancePatch } from "./paths.ts";
import { cssColor, describeSingle, resolveRow } from "./resolve.ts";
import type { BaseResult, Paint, RollupLike, Row, SignalReason, Sourced } from "./resolve.ts";

/** A small round sample. An empty swatch stands for "transparent". */
export function swatch(parent: HTMLElement, paint: Paint | null): HTMLElement {
  const el = parent.createSpan({ cls: "litmus-swatch" });
  const color = cssColor(paint);
  if (color) el.style.setProperty("--litmus-swatch", color);
  return el;
}

export const SIGNAL_LABELS: Record<SignalType, string> = {
  none: "None",
  modified: "Last modified",
  created: "Created",
  date: "Date property",
  value: "Value property",
  tag: "Tag",
  tasks: "Unchecked tasks",
};

export class FolderSignalModal extends Modal {
  private heading: string;
  private current: SignalType | undefined;
  private onSave: (signal: SignalType | null) => void;

  constructor(
    app: App,
    heading: string,
    current: SignalType | undefined,
    onSave: (signal: SignalType | null) => void,
  ) {
    super(app);
    this.heading = heading;
    this.current = current;
    this.onSave = onSave;
  }

  onOpen() {
    this.setTitle(this.heading);
    let chosen: string = this.current ?? "default";
    new Setting(this.contentEl)
      .setName("Folder signal")
      .setDesc("Overrides the vault signal for files inside this folder.")
      .addDropdown((d) => {
        d.addOption("default", "Default (vault signal)");
        for (const s of SIGNAL_TYPES) d.addOption(s, SIGNAL_LABELS[s]);
        d.setValue(chosen);
        d.onChange((v) => (chosen = v));
      });
    new Setting(this.contentEl).addButton((b) =>
      b
        .setButtonText("Save")
        .setCta()
        .onClick(() => {
          this.close();
          this.onSave(chosen === "default" ? null : (chosen as SignalType));
        }),
    );
  }

  onClose() {
    this.contentEl.empty();
  }
}

export class ColorModal extends Modal {
  private heading: string;
  private current: Color | undefined;
  private onPick: (color: Color) => void;
  private palette: readonly PaletteColor[];

  constructor(
    app: App,
    heading: string,
    current: Color | undefined,
    onPick: (color: Color) => void,
    palette: readonly PaletteColor[] = [],
  ) {
    super(app);
    this.heading = heading;
    this.current = current;
    this.onPick = onPick;
    this.palette = palette;
  }

  onOpen() {
    this.setTitle(this.heading);
    if (this.palette.length > 0) {
      this.contentEl.createDiv({ text: "Named palette", cls: "setting-item-name" });
      const named = this.contentEl.createDiv({ cls: "litmus-colors" });
      for (const entry of this.palette) {
        const ref = `${PALETTE_PREFIX}${entry.id}`;
        const button = named.createEl("button", { cls: "litmus-color" });
        swatch(button, { color: entry.color });
        button.createSpan({ text: entry.name || entry.id });
        button.setAttribute("aria-pressed", String(ref === this.current));
        button.addEventListener("click", () => this.pick(ref));
      }
    }
    const grid = this.contentEl.createDiv({ cls: "litmus-colors" });
    for (const name of THEME_COLORS) {
      const button = grid.createEl("button", { cls: "litmus-color" });
      swatch(button, { color: name });
      button.createSpan({ text: name[0].toUpperCase() + name.slice(1) });
      button.setAttribute("aria-pressed", String(name === this.current));
      button.addEventListener("click", () => this.pick(name));
      if (name === this.current) button.focus();
    }

    let hex = this.current?.startsWith("#") ? this.current : "";
    const custom = new Setting(this.contentEl).setName("Custom color").setDesc("Hex, such as #3a7bd5");
    custom.addText((text) => {
      text.setPlaceholder("#rrggbb").setValue(hex);
      text.onChange((v) => (hex = v.trim()));
      text.inputEl.setAttribute("aria-label", "Custom hex color");
      text.inputEl.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        this.pickHex(hex, custom);
      });
    });
    custom.addButton((b) => b.setButtonText("Use").onClick(() => this.pickHex(hex, custom)));
  }

  onClose() {
    this.contentEl.empty();
  }

  private pickHex(hex: string, setting: Setting) {
    const value = hex.startsWith("#") ? hex : `#${hex}`;
    if (isColor(value)) this.pick(value.toLowerCase());
    else setting.setDesc("Enter six hex digits, such as #3a7bd5");
  }

  private pick(color: Color) {
    this.close();
    this.onPick(color);
  }
}

function describeBase(base: BaseResult, palette: readonly PaletteColor[] = []): string {
  switch (base.source) {
    case "own":
      return `${formatColorToken(base.rawColor ?? base.color, palette)}, chosen on this row.`;
    case "inherited":
      return `${formatColorToken(base.rawColor ?? base.color, palette)}, inherited from "${base.from}".`;
    case "rule":
      return `${formatColorToken(base.rawColor ?? base.color, palette)}, matched rule "${base.pattern}".`;
    case "inherited-rule":
      return `${formatColorToken(base.rawColor ?? base.color, palette)}, from "${base.from}" (rule "${base.pattern}").`;
    case "off":
      return `No color: base color is turned off on "${base.from}".`;
    case "none":
      return "No color: nothing is chosen here or on a parent folder.";
  }
}

function describeSignal(reason: SignalReason): string {
  switch (reason.type) {
    case "none":
      return "No color: the signal is set to none.";
    case "folder":
      return "No color: signals apply to files only.";
    case "modified":
    case "created": {
      const verb = reason.type === "modified" ? "Last modified" : "Created";
      const days = Math.floor(reason.days);
      const age = days === 0 ? "less than a day ago" : `${days} day${days === 1 ? "" : "s"} ago`;
      return `${verb} ${age}: ${Math.round(reason.mix * 100)}% of the way from fresh to stale.`;
    }
    case "date": {
      const name = `"${reason.property}"`;
      if (!("date" in reason)) {
        return reason.state === "missing"
          ? `No color: ${name} is not set.`
          : `No color: ${name} is not a date (YYYY-MM-DD).`;
      }
      const n = Math.abs(reason.daysUntil);
      const days = `${n} day${n === 1 ? "" : "s"}`;
      const when = n === 0 ? "today" : reason.daysUntil < 0 ? `${days} ago` : `in ${days}`;
      const lead = { overdue: "Overdue", soon: "Due soon", later: "No color yet" }[reason.state];
      return `${lead}: ${name} is ${reason.date} (${when}).`;
    }
    case "value": {
      const name = `"${reason.property}"`;
      if (!("value" in reason)) {
        return reason.state === "missing"
          ? `No color: ${name} is not set.`
          : `No color: ${name} matches nothing in the value list.`;
      }
      return `${name} matches "${reason.value}".`;
    }
    case "tag": {
      if (!("tag" in reason)) {
        return reason.state === "missing"
          ? "No color: this note has no tags."
          : "No color: no tag matches the tag list.";
      }
      return `Matches tag "#${reason.tag}".`;
    }
    case "tasks": {
      if (reason.open > 0) {
        return `${reason.open} open task${reason.open === 1 ? "" : "s"} (${reason.done} done).`;
      }
      if (reason.done > 0) return `All ${reason.done} task${reason.done === 1 ? "" : "s"} done.`;
      return "No color: this note has no tasks.";
    }
    case "rollup":
      return reason.count === 1
        ? `Rolled up from "${reason.fromPath}".`
        : `Rolled up from ${reason.count} notes (including "${reason.fromPath}").`;
  }
}

/** Dropdown values that are not a fill or strength. */
const DEFAULT = "default";
const MIXED = "mixed";

export class AppearanceModal extends Modal {
  private heading: string;
  private own: Appearance[];
  private onSave: (patch: AppearancePatch) => void;

  constructor(app: App, heading: string, own: Appearance[], onSave: (patch: AppearancePatch) => void) {
    super(app);
    this.heading = heading;
    this.own = own;
    this.onSave = onSave;
  }

  onOpen() {
    this.setTitle(this.heading);
    // Only fields the user changes end up in the patch.
    const patch: AppearancePatch = {};
    this.field("Fill", "fill", FILLS, FILL_NAMES, (v) => {
      if (v === MIXED) delete patch.fill;
      else patch.fill = isFill(v) ? v : null;
    });
    this.field("Strength", "strength", STRENGTHS, STRENGTH_NAMES, (v) => {
      if (v === MIXED) delete patch.strength;
      else patch.strength = isStrength(v) ? v : null;
    });
    new Setting(this.contentEl).addButton((b) =>
      b
        .setButtonText("Save")
        .setCta()
        .onClick(() => {
          this.close();
          this.onSave(patch);
        }),
    );
  }

  onClose() {
    this.contentEl.empty();
  }

  private field<T extends string>(
    label: string,
    key: keyof Appearance,
    options: readonly T[],
    names: Record<T, string>,
    change: (value: string) => void,
  ) {
    const current = new Set(this.own.map((a) => a[key] ?? DEFAULT));
    new Setting(this.contentEl).setName(label).addDropdown((d) => {
      if (current.size > 1) d.addOption(MIXED, "Mixed (keep as is)");
      d.addOption(DEFAULT, "Default");
      for (const option of options) d.addOption(option, names[option]);
      d.setValue(current.size > 1 ? MIXED : [...current][0]);
      d.onChange(change);
    });
  }
}

function describeSetting<T>(setting: Sourced<T>, name: string): string {
  switch (setting.source) {
    case "own":
      return `${name}, chosen on this row.`;
    case "inherited":
      return `${name}, inherited from "${setting.from}".`;
    case "folder-default":
      return `${name}, the folder default.`;
    case "default":
      return `${name}, the vault default.`;
  }
}

export interface WhyActions {
  changeBase: () => void;
  turnBaseOff: () => void;
  resetBase: () => void;
  changeAppearance: () => void;
  changeFolderSignal?: () => void;
  openSettings: () => void;
}

export class WhyModal extends Modal {
  private getRow: () => Row;
  private getSettings: () => Settings;
  private actions?: WhyActions;
  private getRollup?: () => RollupLike | null;

  constructor(
    app: App,
    row: Row | (() => Row),
    settings: Settings | (() => Settings),
    actions?: WhyActions,
    getRollup?: () => RollupLike | null,
  ) {
    super(app);
    this.getRow = typeof row === "function" ? row : () => row;
    this.getSettings = typeof settings === "function" ? settings : () => settings;
    this.actions = actions;
    this.getRollup = getRollup;
  }

  onOpen() {
    this.setTitle("Why this color?");
    this.render();
  }

  refresh() {
    if (this.contentEl.isConnected) this.render();
  }

  onClose() {
    this.contentEl.empty();
  }

  private render() {
    this.contentEl.empty();
    const row = this.getRow();
    const settings = this.getSettings();
    this.contentEl.createEl("p", { text: row.path, cls: "litmus-why-path" });
    const rollup = this.getRollup ? this.getRollup() : null;
    const { base, signal, appearance } = resolveRow(row, settings, Date.now(), rollup);
    this.line("Left (base)", base.color ? { color: base.color } : null, describeBase(base, settings.palette));
    let signalText = describeSignal(signal.reason);
    if (signal.signalSource?.source === "own") signalText += ` (folder override on this row).`;
    else if (signal.signalSource?.source === "inherited") signalText += ` (from "${signal.signalSource.from}").`;
    if (signal.usedFallback) signalText += " [fallback signal]";
    this.line("Right (signal)", signal.paint, signalText);
    const { fill, strength } = appearance;
    const single = describeSingle(base, signal, fill.value, settings);
    if (single) this.line("Single color", null, single);
    this.line("Fill", null, describeSetting(fill, FILL_NAMES[fill.value]));
    this.line("Strength", null, describeSetting(strength, STRENGTH_NAMES[strength.value]));

    if (this.actions) {
      const a = this.actions;
      const bar = new Setting(this.contentEl).setName("Actions").setClass("litmus-why-actions");
      bar.addButton((b) => b.setButtonText("Base color").onClick(a.changeBase));
      bar.addButton((b) => b.setButtonText("Turn off").onClick(a.turnBaseOff));
      bar.addButton((b) => b.setButtonText("Reset").onClick(a.resetBase));
      bar.addButton((b) => b.setButtonText("Appearance").onClick(a.changeAppearance));
      if (a.changeFolderSignal) {
        bar.addButton((b) => b.setButtonText("Folder signal").onClick(a.changeFolderSignal!));
      }
      bar.addButton((b) => b.setButtonText("Settings").onClick(a.openSettings));
    }
  }

  private line(label: string, paint: Paint | null, text: string) {
    const line = this.contentEl.createDiv({ cls: "litmus-why" });
    const dot = swatch(line, paint);
    if (label !== "Left (base)" && label !== "Right (signal)") dot.addClass("litmus-swatch-blank");
    const body = line.createDiv();
    body.createEl("strong", { text: label });
    body.createDiv({ text });
  }
}
