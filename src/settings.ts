import { PluginSettingTab } from "obsidian";
import type { App, Setting, SettingDefinition, SettingDefinitionItem } from "obsidian";
import {
  FILL_NAMES,
  SINGLE_COLOR_NAMES,
  STRENGTH_NAMES,
  TINT_MAX,
  TINT_MIN,
  trimBadge,
} from "./data.ts";
import type { Color, Settings, SignalType, ValueEntry } from "./data.ts";
import { Painter } from "./explorer.ts";
import type LitmusPlugin from "./main.ts";
import { ColorModal, swatch } from "./modals.ts";
import { rowStyle } from "./resolve.ts";

const SIGNAL_NAMES: Record<SignalType, string> = {
  none: "None",
  modified: "Last modified",
  created: "Created",
  date: "Date property",
  value: "Value property",
};

const DAY = 86_400_000;

type Key = keyof Settings;
type ColorKey = "freshColor" | "staleColor" | "overdueColor" | "soonColor";

export class LitmusSettingTab extends PluginSettingTab {
  private plugin: LitmusPlugin;
  private samples = new Set<{ el: HTMLElement; base: boolean; signal: boolean }>();
  /** Keeps a value's row its own while others are added, moved or deleted. */
  private ids = new WeakMap<ValueEntry, string>();
  private nextId = 1;

  constructor(app: App, plugin: LitmusPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  getSettingDefinitions(): SettingDefinitionItem<Key>[] {
    const signal = (...types: SignalType[]) => () => types.includes(this.plugin.settings.signal);
    const byAge = signal("modified", "created");
    const byDate = signal("date");
    const byValue = signal("value");
    return [
      {
        name: "Signal",
        desc: "Drives the right end of each file row.",
        control: { type: "dropdown", key: "signal", options: SIGNAL_NAMES },
      },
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
        ],
      },
      {
        type: "group",
        heading: "Sample",
        items: [
          this.sample("Base and signal color", true, true),
          this.sample("Base color only", true, false),
          this.sample("Signal color only", false, true, () => this.plugin.settings.signal !== "none"),
        ],
      },
      {
        name: "Export and import",
        render: (setting) => {
          setting
            .addButton((b) => b.setButtonText("Export").onClick(() => this.plugin.exportSettings()))
            .addButton((b) => b.setButtonText("Import").onClick(() => this.plugin.importSettings(() => this.update())))
            .addButton((b) =>
              b.setButtonText("Import from File Color").onClick(() => this.plugin.importFromFileColor(() => this.update())),
            );
        },
      },
    ];
  }

  /** Every control writes here. `normalizeSettings` has the last word when settings are loaded again. */
  async setControlValue(key: string, value: unknown): Promise<void> {
    Object.assign(this.plugin.settings, { [key]: typeof value === "string" ? value.trim() : value });
    await this.save();
  }

  private async save() {
    await this.plugin.saveSettings();
    this.drawSamples();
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
    const settings = this.plugin.settings;
    const now = Date.now();
    const time = now - (settings.ageDays / 2) * DAY;
    const frontmatter = {
      [settings.dateProperty.trim()]: "2000-01-01",
      [settings.valueProperty.trim()]: settings.values[0]?.value,
    };
    const row = { path: "sample.md", file: { ctime: time, mtime: time, frontmatter } };
    const painter = new Painter(this.containerEl);
    for (const { el, base, signal } of this.samples) {
      const preview = {
        ...settings,
        base: (base ? { "sample.md": "blue" } : {}) as Settings["base"],
        signal: signal ? settings.signal : ("none" as const),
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

  private colorButton(setting: Setting, label: string, current: () => Color, apply: (color: Color) => void) {
    setting.addButton((b) => {
      const draw = () => {
        b.buttonEl.empty();
        swatch(b.buttonEl, { color: current() });
        b.buttonEl.createSpan({ text: current() });
        b.buttonEl.setAttribute("aria-label", `${label}: ${current()}`);
      };
      draw();
      b.onClick(() =>
        new ColorModal(this.app, label, current(), (c) => {
          apply(c);
          draw();
          void this.save();
        }).open(),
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

  private valueList(visible: () => boolean): SettingDefinitionItem<Key> {
    const { values } = this.plugin.settings;
    return {
      type: "list",
      heading: "Values",
      visible,
      emptyState: "No values yet.",
      addItem: {
        name: "Add value",
        action: () => {
          values.push({ value: "", color: "blue", badge: "", icon: "" });
          void this.save();
          this.update();
        },
      },
      onReorder: (from, to) => {
        values.splice(to, 0, ...values.splice(from, 1));
        void this.save();
      },
      onDelete: (index) => {
        values.splice(index, 1);
        void this.save();
        this.update();
      },
      items: values.map((entry) => this.valueRow(entry)),
    };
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
              void this.save();
            });
          });
        field("Value", "litmus-value-input", entry.value, (v) => (entry.value = v));
        this.colorButton(row, `${name}: color`, () => entry.color, (c) => (entry.color = c));
        field("Badge", "litmus-badge-input", entry.badge, (v) => (entry.badge = trimBadge(v)));
        field("Icon", "litmus-icon-input", entry.icon, (v) => (entry.icon = v.trim()));
      },
    };
  }
}
