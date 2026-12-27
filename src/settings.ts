import { PluginSettingTab, Setting as ObsidianSetting } from "obsidian";
import type { App, Setting, SettingDefinition, SettingDefinitionItem } from "obsidian";
import {
  FILL_NAMES,
  SINGLE_COLOR_NAMES,
  STRENGTH_NAMES,
  TINT_MAX,
  TINT_MIN,
  formatColorToken,
  resolveColorToken,
  trimBadge,
} from "./data.ts";
import type { BaseRule, Color, PaletteColor, RuleTarget, Settings, SignalType, ValueEntry } from "./data.ts";
import { Painter } from "./explorer.ts";
import type LitmusPlugin from "./main.ts";
import { ColorModal, SIGNAL_LABELS, swatch } from "./modals.ts";
import { findOrphans } from "./orphans.ts";
import { previewValueChanges, valuesEqual } from "./preview.ts";
import { rowStyle } from "./resolve.ts";

const SIGNAL_NAMES: Record<SignalType, string> = {
  none: "None",
  modified: "Last modified",
  created: "Created",
  date: "Date property",
  value: "Value property",
  tag: "Tag",
  tasks: "Unchecked tasks",
};

const DAY = 86_400_000;

type Key = keyof Settings;
type ColorKey = "freshColor" | "staleColor" | "overdueColor" | "soonColor" | "openTasksColor" | "doneTasksColor";

export class LitmusSettingTab extends PluginSettingTab {
  private plugin: LitmusPlugin;
  private samples = new Set<{ el: HTMLElement; base: boolean; signal: boolean }>();
  /** Keeps a value's row its own while others are added, moved or deleted. */
  private ids = new WeakMap<ValueEntry, string>();
  private ruleIds = new WeakMap<BaseRule, string>();
  private nextId = 1;
  private draftValueProperty: string | null = null;
  private draftValues: ValueEntry[] | null = null;
  private draftTags: ValueEntry[] | null = null;
  private previewEls = new Set<HTMLElement>();

  constructor(app: App, plugin: LitmusPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  hide(): void {
    this.resetDraft();
    this.previewEls.clear();
    super.hide();
  }

  private ensureDraft(): { valueProperty: string; values: ValueEntry[]; tags: ValueEntry[] } {
    if (this.draftValueProperty === null) {
      this.draftValueProperty = this.plugin.settings.valueProperty;
    }
    if (this.draftValues === null) {
      this.draftValues = this.plugin.settings.values.map((e) => ({ ...e }));
    }
    if (this.draftTags === null) {
      this.draftTags = this.plugin.settings.tags.map((e) => ({ ...e }));
    }
    return { valueProperty: this.draftValueProperty, values: this.draftValues, tags: this.draftTags };
  }

  private resetDraft(): void {
    this.draftValueProperty = null;
    this.draftValues = null;
    this.draftTags = null;
  }

  private isDraftDirty(): boolean {
    if (this.draftValueProperty === null && this.draftValues === null && this.draftTags === null) return false;
    const valuesDirty = !valuesEqual(
      this.plugin.settings.valueProperty,
      this.plugin.settings.values,
      this.draftValueProperty ?? this.plugin.settings.valueProperty,
      this.draftValues ?? this.plugin.settings.values,
    );
    const tagsDirty = !valuesEqual(
      "",
      this.plugin.settings.tags,
      "",
      this.draftTags ?? this.plugin.settings.tags,
    );
    return valuesDirty || tagsDirty;
  }

  private draftSettings(): Settings {
    if (!this.isDraftDirty()) return this.plugin.settings;
    return {
      ...this.plugin.settings,
      valueProperty: this.draftValueProperty ?? this.plugin.settings.valueProperty,
      values: this.draftValues ?? this.plugin.settings.values,
      tags: this.draftTags ?? this.plugin.settings.tags,
    };
  }

  getControlValue(key: string): unknown {
    if (key === "valueProperty") return this.draftValueProperty ?? this.plugin.settings.valueProperty;
    return super.getControlValue(key);
  }

  getSettingDefinitions(): SettingDefinitionItem<Key>[] {
    const signal = (...types: SignalType[]) => () => {
      const active = [
        this.plugin.settings.signal,
        this.plugin.settings.fallbackSignal,
        ...Object.values(this.plugin.settings.folderSignals),
      ];
      return active.some((t) => types.includes(t));
    };
    const byAge = signal("modified", "created");
    const byDate = signal("date");
    const byValue = signal("value");
    const byTag = signal("tag");
    const byTasks = signal("tasks");
    return [
      {
        name: "Signal",
        desc: "Drives the right end of each file row.",
        control: { type: "dropdown", key: "signal", options: SIGNAL_NAMES },
      },
      {
        name: "Fallback signal",
        desc: "Used when the main signal produces no color for a note.",
        control: { type: "dropdown", key: "fallbackSignal", options: SIGNAL_NAMES },
      },
      this.folderSignalsList(),
      this.color("Fresh color", "freshColor", byAge),
      this.color("Stale color", "staleColor", byAge),
      this.days("Days until stale", "ageDays", 1, byAge),
      { name: "Date property", visible: byDate, control: { type: "text", key: "dateProperty" } },
      this.color("Overdue color", "overdueColor", byDate),
      this.color("Soon color", "soonColor", byDate),
      this.days("Soon window in days", "soonDays", 0, byDate),
      {
        name: "Value property",
        desc: "The first matching value below wins. A badge has up to 3 characters. Icons use Obsidian icon names, such as flag, and show with automatic icons on.",
        visible: byValue,
        control: { type: "text", key: "valueProperty" },
      },
      this.valueList(byValue),
      this.valuePreview(byValue),
      {
        name: "Match nested tags",
        desc: "A rule for #status also matches #status/blocked.",
        visible: byTag,
        control: { type: "toggle", key: "tagMatchNested" },
      },
      this.entryList("Tags", "No tags yet.", "Add tag", "tags", byTag),
      this.valuePreview(byTag),
      this.color("Open tasks color", "openTasksColor", byTasks),
      this.color("All tasks done color", "doneTasksColor", byTasks),
      {
        name: "Show open task count badge",
        desc: "Display the number of unchecked tasks on the right side of the row.",
        visible: byTasks,
        control: { type: "toggle", key: "taskCountBadge" },
      },
      {
        type: "group",
        heading: "Appearance",
        items: [
          {
            name: "Default fill",
            desc: "Any file or folder can override this from its menu.",
            control: { type: "dropdown", key: "fill", options: FILL_NAMES },
          },
          { name: "Default strength", control: { type: "dropdown", key: "strength", options: STRENGTH_NAMES } },
          {
            name: "Folder fill",
            desc: "Optional separate default fill for folders.",
            control: { type: "dropdown", key: "folderFill", options: { same: "Same as default", ...FILL_NAMES } },
          },
          {
            name: "Folder strength",
            desc: "Optional separate default strength for folders.",
            control: { type: "dropdown", key: "folderStrength", options: { same: "Same as default", ...STRENGTH_NAMES } },
          },
          {
            name: "Single color rows",
            desc: "For rows with only a base or only a signal color: fade one end out, or fill the whole row.",
            control: { type: "dropdown", key: "singleColor", options: SINGLE_COLOR_NAMES },
          },
          {
            name: "Tint strength",
            desc: "For soft backgrounds: how strong the colors are behind the file names.",
            control: { type: "slider", key: "tint", min: TINT_MIN, max: TINT_MAX, step: 1 },
          },
          {
            name: "Automatic icons",
            desc: "Adds an icon to each row, from its value, name or file type.",
            control: { type: "toggle", key: "autoIcons" },
          },
          {
            name: "Color Bookmarks pane",
            desc: "Color bookmarked files and folders to match the File Explorer.",
            control: { type: "toggle", key: "colorBookmarks" },
          },
          {
            name: "Indent color band",
            desc: "Start row colors at each item's tree level instead of the left edge.",
            control: { type: "toggle", key: "indentBand" },
          },
          {
            name: "Subtree indent rails",
            desc: "Color each folder's vertical indent guide line with its base color.",
            control: { type: "toggle", key: "indentRails" },
          },
          {
            name: "Depth fade",
            desc: "Gently soften background tint strength for deeper nested folders and files.",
            control: { type: "toggle", key: "depthFade" },
          },
          {
            name: "Depth fade per level",
            desc: "Percent tint reduction per nesting level.",
            visible: () => this.plugin.settings.depthFade,
            control: { type: "slider", key: "depthFadeStep", min: 5, max: 30, step: 1 },
          },
          {
            name: "Color open tabs",
            desc: "Color open file tab headers to match the File Explorer.",
            control: { type: "toggle", key: "colorTabs" },
          },
          {
            name: "Color Quick Switcher",
            desc: "Color file suggestions in the Quick Switcher to match the File Explorer.",
            control: { type: "toggle", key: "colorQuickSwitcher" },
          },
          {
            name: "Color Search results",
            desc: "Color file headings in Search results to match the File Explorer.",
            control: { type: "toggle", key: "colorSearch" },
          },
          {
            name: "Folder signal roll-up",
            desc: "Show the highest-priority note signal inside a folder on the folder row.",
            control: { type: "toggle", key: "folderRollup" },
          },
        ],
      },
      this.paletteList(),
      this.baseRulesList(),
      {
        type: "group",
        heading: "Sample",
        items: [
          this.sample("Base and signal color", true, true),
          this.sample("Base color only", true, false),
          this.sample(
            "Signal color only",
            false,
            true,
            () => this.plugin.settings.signal !== "none" || this.plugin.settings.fallbackSignal !== "none",
          ),
        ],
      },
      {
        name: "Orphaned paths",
        desc: "Find stored choices whose files or folders were moved or deleted outside Obsidian.",
        render: (setting) => {
          const count = findOrphans(
            this.plugin.settings,
            (path) => this.app.vault.getAbstractFileByPath(path) !== null,
          ).length;
          setting.setDesc(
            count === 0
              ? "No orphaned paths found."
              : `${count} stored path${count === 1 ? "" : "s"} no longer exist in this vault.`,
          );
          setting.addButton((b) =>
            b.setButtonText("Manage").onClick(() => this.plugin.manageOrphans(() => this.update())),
          );
        },
      },
      {
        name: "Export and import",
        render: (setting) => {
          setting
            .addButton((b) => b.setButtonText("Export").onClick(() => this.plugin.exportSettings()))
            .addButton((b) =>
              b.setButtonText("Import").onClick(() =>
                this.plugin.importSettings(() => {
                  this.resetDraft();
                  this.update();
                }),
              ),
            )
            .addButton((b) =>
              b.setButtonText("Import from File Color").onClick(() =>
                this.plugin.importFromFileColor(() => {
                  this.resetDraft();
                  this.update();
                }),
              ),
            );
        },
      },
    ];
  }

  /** Every control writes here. `normalizeSettings` has the last word when settings are loaded again. */
  async setControlValue(key: string, value: unknown): Promise<void> {
    if (key === "valueProperty") {
      this.ensureDraft();
      this.draftValueProperty = typeof value === "string" ? value.trim() : "";
      this.drawPreview();
      this.drawSamples();
      return;
    }
    Object.assign(this.plugin.settings, { [key]: typeof value === "string" ? value.trim() : value });
    await this.save();
  }

  private async save() {
    await this.plugin.saveSettings();
    this.drawSamples();
    this.drawPreview();
  }

  private sample(name: string, base: boolean, signal: boolean, visible?: () => boolean): SettingDefinition<Key> {
    return {
      name,
      searchable: false,
      visible,
      render: (setting) => {
        setting.setClass("litmus-sample-row");
        const el = setting.settingEl.createDiv({ cls: "nav-file-title litmus-sample" });
        el.createDiv({ cls: "nav-file-title-content", text: name });
        const sample = { el, base, signal };
        this.samples.add(sample);
        this.drawSamples();
        // Obsidian clears the row's own parts before drawing it again, but not what we add beside them.
        return () => {
          this.samples.delete(sample);
          el.remove();
        };
      },
    };
  }

  /** A blue base and a signal that shows something with the current options, together and apart. */
  private drawSamples() {
    const settings = this.draftSettings();
    const now = Date.now();
    const time = now - (settings.ageDays / 2) * DAY;
    const frontmatter = {
      [settings.dateProperty.trim()]: "2000-01-01",
      [settings.valueProperty.trim()]: settings.values[0]?.value,
    };
    const tags = settings.tags[0]?.value ? [settings.tags[0].value] : [];
    const row = { path: "sample.md", file: { ctime: time, mtime: time, frontmatter, tags, tasks: { open: 3, done: 1 } } };
    const painter = new Painter(this.containerEl);
    for (const { el, base, signal } of this.samples) {
      const preview = {
        ...settings,
        base: (base ? { "sample.md": "blue" } : {}) as Settings["base"],
        signal: signal ? settings.signal : ("none" as const),
        fallbackSignal: signal ? settings.fallbackSignal : ("none" as const),
        folderSignals: signal ? settings.folderSignals : {},
        appearance: {},
      };
      painter.paint(el, rowStyle(row, preview, now, (id) => this.plugin.knownIcon(id)));
    }
    painter.done();
  }

  private color(name: string, key: ColorKey, visible: () => boolean): SettingDefinition<Key> {
    return {
      name,
      visible,
      render: (setting) => {
        this.colorButton(setting, name, () => this.plugin.settings[key], (c) => {
          this.plugin.settings[key] = c;
        });
      },
    };
  }

  private colorButton(
    setting: Setting,
    label: string,
    current: () => Color,
    apply: (color: Color) => void,
    persist = true,
    palette: readonly PaletteColor[] = [],
  ) {
    setting.addButton((b) => {
      const draw = () => {
        b.buttonEl.empty();
        const raw = current();
        const resolved = resolveColorToken(raw, palette);
        const labelText = formatColorToken(raw, palette);
        swatch(b.buttonEl, resolved ? { color: resolved } : null);
        b.buttonEl.createSpan({ text: labelText });
        b.buttonEl.setAttribute("aria-label", `${label}: ${labelText}`);
      };
      draw();
      b.onClick(() =>
        new ColorModal(
          this.app,
          label,
          current(),
          (c) => {
            apply(c);
            draw();
            if (persist) void this.save();
          },
          palette,
        ).open(),
      );
    });
  }

  private days(name: string, key: "ageDays" | "soonDays", min: number, visible: () => boolean): SettingDefinition<Key> {
    return {
      name,
      visible,
      control: {
        type: "number",
        key,
        min,
        step: 1,
        validate: (n) => (Number.isInteger(n) && n >= min ? undefined : `Use a whole number, ${min} or more.`),
      },
    };
  }

  private folderSignalsList(): SettingDefinitionItem<Key> {
    const overrides = this.plugin.settings.folderSignals;
    const entries = Object.entries(overrides).sort(([a], [b]) => a.localeCompare(b));
    return {
      type: "group",
      heading: "Folder signal overrides",
      visible: () => entries.length > 0,
      items: entries.map(([path, sig]) => ({
        name: path,
        desc: SIGNAL_LABELS[sig],
        render: (setting) => {
          setting.addButton((b) =>
            b.setButtonText("Remove").onClick(() => {
              const next = new Map(Object.entries(this.plugin.settings.folderSignals));
              next.delete(path);
              this.plugin.settings.folderSignals = Object.fromEntries(next);
              void this.save().then(() => this.update());
            }),
          );
        },
      })),
    };
  }

  private paletteList(): SettingDefinitionItem<Key> {
    const { palette } = this.plugin.settings;
    return {
      type: "list",
      heading: "Named palette",
      emptyState: "No named swatches yet.",
      addItem: {
        name: "Add swatch",
        action: () => {
          const id = `swatch-${Date.now().toString(36)}-${palette.length + 1}`;
          palette.push({ id, name: "New swatch", color: "blue" });
          void this.save();
          this.update();
        },
      },
      onDelete: (index) => {
        palette.splice(index, 1);
        void this.save();
        this.update();
      },
      items: palette.map((entry) => this.paletteRow(entry)),
    };
  }

  private paletteRow(entry: PaletteColor): SettingDefinition<Key> {
    return {
      id: `palette-${entry.id}`,
      name: entry.name || entry.id,
      searchable: false,
      render: (row) => {
        row.setClass("litmus-value");
        row.addText((t) => {
          t.inputEl.addClass("litmus-value-input");
          t.setPlaceholder("Name").setValue(entry.name);
          t.onChange((v) => {
            entry.name = v;
            void this.save();
          });
        });
        this.colorButton(
          row,
          `${entry.name || entry.id}: color`,
          () => entry.color,
          (c) => {
            entry.color = c;
            void this.save().then(() => this.update());
          },
          false,
        );
      },
    };
  }

  private baseRulesList(): SettingDefinitionItem<Key> {
    const rules = this.plugin.settings.baseRules;
    return {
      type: "list",
      heading: "Auto-base rules",
      emptyState: "No auto-base rules yet.",
      addItem: {
        name: "Add rule",
        action: () => {
          rules.push({ pattern: "", color: "blue", target: "both" });
          void this.save();
          this.update();
        },
      },
      onReorder: (from, to) => {
        rules.splice(to, 0, ...rules.splice(from, 1));
        void this.save();
      },
      onDelete: (index) => {
        rules.splice(index, 1);
        void this.save();
        this.update();
      },
      items: rules.map((rule) => this.baseRuleRow(rule)),
    };
  }

  private baseRuleRow(rule: BaseRule): SettingDefinition<Key> {
    let id = this.ruleIds.get(rule);
    if (!id) this.ruleIds.set(rule, (id = `rule-${this.nextId++}`));
    return {
      id,
      name: rule.pattern || "New rule",
      searchable: false,
      render: (row) => {
        row.setClass("litmus-value");
        row.addText((t) => {
          t.inputEl.addClass("litmus-value-input");
          t.setPlaceholder("Pattern (e.g. Clients/*)").setValue(rule.pattern);
          t.onChange((v) => {
            rule.pattern = v.trim();
            void this.save();
          });
        });
        row.addDropdown((d) => {
          d.addOption("both", "Files & folders");
          d.addOption("folder", "Folders only");
          d.addOption("file", "Files only");
          d.setValue(rule.target);
          d.onChange((v) => {
            rule.target = v as RuleTarget;
            void this.save();
          });
        });
        this.colorButton(
          row,
          `${rule.pattern || "Rule"}: color`,
          () => rule.color,
          (c) => {
            rule.color = c;
          },
          true,
          this.plugin.settings.palette,
        );
      },
    };
  }

  private valueList(visible: () => boolean): SettingDefinitionItem<Key> {
    return this.entryList("Values", "No values yet.", "Add value", "values", visible);
  }

  private entryList(
    heading: string,
    emptyState: string,
    addLabel: string,
    draftKey: "values" | "tags",
    visible: () => boolean,
  ): SettingDefinitionItem<Key> {
    const entries = this.ensureDraft()[draftKey];
    return {
      type: "list",
      heading,
      visible,
      emptyState,
      addItem: {
        name: addLabel,
        action: () => {
          entries.push({ value: "", color: "blue", badge: "", icon: "" });
          this.drawPreview();
          this.drawSamples();
          this.update();
        },
      },
      onReorder: (from, to) => {
        entries.splice(to, 0, ...entries.splice(from, 1));
        this.drawPreview();
        this.drawSamples();
      },
      onDelete: (index) => {
        entries.splice(index, 1);
        this.drawPreview();
        this.drawSamples();
        this.update();
      },
      items: entries.map((entry) => this.valueRow(entry)),
    };
  }

  private valuePreview(visible: () => boolean): SettingDefinition<Key> {
    return {
      name: "Preview changes",
      searchable: false,
      visible,
      render: (setting) => {
        setting.setClass("litmus-sample-row");
        const box = setting.settingEl.createDiv({ cls: "litmus-preview" });
        this.previewEls.add(box);
        this.drawPreview();
        return () => {
          this.previewEls.delete(box);
          box.remove();
        };
      },
    };
  }

  private drawPreview() {
    if (this.previewEls.size === 0) return;
    for (const box of this.previewEls) this.renderPreviewInto(box);
  }

  private renderPreviewInto(box: HTMLElement) {
    box.empty();
    if (!this.isDraftDirty()) {
      box.createDiv({
        cls: "litmus-why-path",
        text: "Edit values above to preview which notes will change before saving.",
      });
      return;
    }

    const after = this.draftSettings();
    const rows = this.app.vault.getFiles().map((f) => this.plugin.row(f));
    const result = previewValueChanges(rows, this.plugin.settings, after, Date.now(), (id) => this.plugin.knownIcon(id));
    const summary =
      result.total === 0
        ? "No notes will change color."
        : `${result.total} note${result.total === 1 ? "" : "s"} will change (${result.added} added, ${result.updated} changed, ${result.removed} removed).`;

    new ObsidianSetting(box)
      .setName("Unsaved value changes")
      .setDesc(summary)
      .addButton((b) =>
        b
          .setButtonText("Discard")
          .onClick(() => {
            this.resetDraft();
            this.drawSamples();
            this.update();
          }),
      )
      .addButton((b) =>
        b
          .setButtonText("Apply changes")
          .setCta()
          .onClick(() => {
            const draft = this.ensureDraft();
            this.plugin.settings.valueProperty = draft.valueProperty.trim();
            this.plugin.settings.values = draft.values.map((e) => ({
              value: e.value,
              color: e.color,
              badge: trimBadge(e.badge),
              icon: e.icon.trim(),
            }));
            this.plugin.settings.tags = draft.tags.map((e) => ({
              value: e.value.trim().replace(/^#+/, ""),
              color: e.color,
              badge: trimBadge(e.badge),
              icon: e.icon.trim(),
            }));
            this.resetDraft();
            void this.save().then(() => this.update());
          }),
      );

    if (result.changed.length > 0) {
      const list = box.createDiv({ cls: "litmus-preview-list" });
      for (const item of result.changed.slice(0, 15)) {
        const line = list.createDiv({ cls: "litmus-preview-item" });
        const beforeColor = item.before?.right ?? item.before?.left ?? null;
        const afterColor = item.after?.right ?? item.after?.left ?? null;
        swatch(line, beforeColor ? { color: cssToSwatch(beforeColor) } : null);
        line.createSpan({ cls: "litmus-preview-arrow", text: "->" });
        swatch(line, afterColor ? { color: cssToSwatch(afterColor) } : null);
        const badgeText = item.after?.badge ? ` [${item.after.badge}]` : "";
        line.createSpan({ text: `${item.path}${badgeText} (${item.kind})` });
      }
      if (result.changed.length > 15) {
        list.createDiv({ cls: "litmus-why-path", text: `...and ${result.changed.length - 15} more` });
      }
    }
  }

  private valueRow(entry: ValueEntry): SettingDefinition<Key> {
    let id = this.ids.get(entry);
    if (!id) this.ids.set(entry, (id = `value-${this.nextId++}`));
    const name = entry.value || "New value";
    return {
      id,
      name,
      searchable: false,
      render: (row) => {
        row.setClass("litmus-value");
        const field = (label: string, cls: string, value: string, apply: (value: string) => void) =>
          row.addText((t) => {
            t.inputEl.addClass(cls);
            t.inputEl.setAttribute("aria-label", `${name}: ${label.toLowerCase()}`);
            t.setPlaceholder(label).setValue(value);
            t.onChange((v) => {
              apply(v);
              this.drawPreview();
              this.drawSamples();
            });
          });
        field("Value", "litmus-value-input", entry.value, (v) => (entry.value = v));
        this.colorButton(
          row,
          `${name}: color`,
          () => entry.color,
          (c) => {
            entry.color = c;
            this.drawPreview();
            this.drawSamples();
          },
          false,
        );
        field("Badge", "litmus-badge-input", entry.badge, (v) => (entry.badge = trimBadge(v)));
        field("Icon", "litmus-icon-input", entry.icon, (v) => (entry.icon = v.trim()));
      },
    };
  }
}

/** Converts a CSS color string from `rowStyle` back into a `Color` token accepted by `swatch`. */
function cssToSwatch(css: string): Color {
  const m = /^var\(--color-([a-z]+)\)$/.exec(css);
  return m ? m[1] : css;
}
