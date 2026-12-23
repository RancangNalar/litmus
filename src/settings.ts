import { PluginSettingTab, Setting } from "obsidian";
import type { App } from "obsidian";
import {
  FILLS,
  FILL_NAMES,
  SIGNAL_TYPES,
  SINGLE_COLORS,
  SINGLE_COLOR_NAMES,
  STRENGTHS,
  STRENGTH_NAMES,
  TINT_MAX,
  TINT_MIN,
  isFill,
  isSingleColor,
  isStrength,
  trimBadge,
} from "./data.ts";
import type { Color, Settings, SignalType } from "./data.ts";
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

export class LitmusSettingTab extends PluginSettingTab {
  private plugin: LitmusPlugin;
  private samples: { el: HTMLElement; base: boolean; signal: boolean }[] = [];

  constructor(app: App, plugin: LitmusPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    const scroll = containerEl.scrollTop;
    containerEl.empty();
    const settings = this.plugin.settings;

    new Setting(containerEl)
      .setName("Signal")
      .setDesc("Drives the right end of each file row.")
      .addDropdown((d) => {
        for (const type of SIGNAL_TYPES) d.addOption(type, SIGNAL_NAMES[type]);
        d.setValue(settings.signal).onChange(async (v) => {
          this.plugin.settings.signal = v as SignalType;
          await this.save();
          this.display();
        });
      });

    if (settings.signal === "modified" || settings.signal === "created") {
      this.color("Fresh color", "freshColor");
      this.color("Stale color", "staleColor");
      this.days("Days until stale", "ageDays", 1);
    } else if (settings.signal === "date") {
      this.property("Date property", "dateProperty");
      this.color("Overdue color", "overdueColor");
      this.color("Soon color", "soonColor");
      this.days("Soon window in days", "soonDays", 0);
    } else if (settings.signal === "value") {
      this.property("Value property", "valueProperty");
      this.valueList();
    }

    new Setting(containerEl).setName("Appearance").setHeading();
    new Setting(containerEl)
      .setName("Default fill")
      .setDesc("Any file or folder can override this from its menu.")
      .addDropdown((d) => {
        for (const fill of FILLS) d.addOption(fill, FILL_NAMES[fill]);
        d.setValue(settings.fill).onChange(async (v) => {
          if (isFill(v)) this.plugin.settings.fill = v;
          await this.save();
        });
      });
    new Setting(containerEl).setName("Default strength").addDropdown((d) => {
      for (const strength of STRENGTHS) d.addOption(strength, STRENGTH_NAMES[strength]);
      d.setValue(settings.strength).onChange(async (v) => {
        if (isStrength(v)) this.plugin.settings.strength = v;
        await this.save();
      });
    });
    new Setting(containerEl)
      .setName("Single color rows")
      .setDesc("For rows with only a base or only a signal color: fade one end out, or fill the whole row.")
      .addDropdown((d) => {
        for (const single of SINGLE_COLORS) d.addOption(single, SINGLE_COLOR_NAMES[single]);
        d.setValue(settings.singleColor).onChange(async (v) => {
          if (isSingleColor(v)) this.plugin.settings.singleColor = v;
          await this.save();
        });
      });
    new Setting(containerEl)
      .setName("Tint strength")
      .setDesc("For soft backgrounds: how strong the colors are behind the file names.")
      .addSlider((s) =>
        s
          .setLimits(TINT_MIN, TINT_MAX, 1)
          .setValue(settings.tint)
          .setDynamicTooltip()
          .onChange(async (v) => {
            this.plugin.settings.tint = v;
            await this.save();
          }),
      );

    new Setting(containerEl)
      .setName("Automatic icons")
      .setDesc("Adds an icon to each row, from its value, name or file type.")
      .addToggle((t) =>
        t.setValue(settings.autoIcons).onChange(async (v) => {
          this.plugin.settings.autoIcons = v;
          await this.save();
        }),
      );

    new Setting(containerEl)
      .setName("Export and import")
      .addButton((b) => b.setButtonText("Export").onClick(() => this.plugin.exportSettings()))
      .addButton((b) => b.setButtonText("Import").onClick(() => this.plugin.importSettings(() => this.display())));

    new Setting(containerEl).setName("Sample").setHeading();
    const sample = (text: string, base: boolean, signal: boolean) => {
      const el = containerEl.createDiv({ cls: "nav-file-title litmus-sample" });
      el.createDiv({ cls: "nav-file-title-content", text });
      return { el, base, signal };
    };
    this.samples = [sample("Base and signal color", true, true), sample("Base color only", true, false)];
    if (settings.signal !== "none") this.samples.push(sample("Signal color only", false, true));
    this.drawSample();
    containerEl.scrollTop = scroll;
  }

  private async save() {
    await this.plugin.saveSettings();
    this.drawSample();
  }

  /** A blue base and a signal that shows something with the current options, together and apart. */
  private drawSample() {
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

  private color(name: string, key: "freshColor" | "staleColor" | "overdueColor" | "soonColor") {
    const setting = new Setting(this.containerEl).setName(name);
    this.colorButton(setting, name, this.plugin.settings[key], (c) => {
      this.plugin.settings[key] = c;
    });
  }

  private colorButton(setting: Setting, label: string, current: Color, apply: (color: Color) => void) {
    setting.addButton((b) => {
      b.buttonEl.empty();
      swatch(b.buttonEl, { color: current });
      b.buttonEl.createSpan({ text: current });
      b.buttonEl.setAttribute("aria-label", `${label}: ${current}`);
      b.onClick(() =>
        new ColorModal(this.app, label, current, async (c) => {
          apply(c);
          await this.save();
          this.display();
        }).open(),
      );
    });
  }

  private days(name: string, key: "ageDays" | "soonDays", min: number) {
    new Setting(this.containerEl).setName(name).addText((t) => {
      t.inputEl.type = "number";
      t.inputEl.min = String(min);
      t.setValue(String(this.plugin.settings[key])).onChange(async (v) => {
        const n = Number(v);
        if (v.trim() === "" || !Number.isInteger(n) || n < min) return;
        this.plugin.settings[key] = n;
        await this.save();
      });
    });
  }

  private property(name: string, key: "dateProperty" | "valueProperty") {
    new Setting(this.containerEl).setName(name).addText((t) =>
      t.setValue(this.plugin.settings[key]).onChange(async (v) => {
        this.plugin.settings[key] = v.trim();
        await this.save();
      }),
    );
  }

  private valueList() {
    new Setting(this.containerEl)
      .setName("Values")
      .setDesc("The first matching entry wins. A badge has up to 3 characters. Icons use Obsidian icon names, such as flag, and show with automatic icons on.")
      .setHeading();

    const values = this.plugin.settings.values;
    const change = async (edit: () => void) => {
      edit();
      await this.save();
      this.display();
    };
    values.forEach((entry, i) => {
      const row = new Setting(this.containerEl).setClass("litmus-value");
      const label = `Entry ${i + 1}`;
      row.addText((t) => {
        t.inputEl.setAttribute("aria-label", `${label} value`);
        t.setPlaceholder("Value").setValue(entry.value);
        t.onChange(async (v) => {
          entry.value = v;
          await this.save();
        });
      });
      this.colorButton(row, `${label} color`, entry.color, (c) => (entry.color = c));
      row.addText((t) => {
        t.inputEl.addClass("litmus-badge-input");
        t.inputEl.setAttribute("aria-label", `${label} badge`);
        t.setPlaceholder("Badge").setValue(entry.badge);
        t.onChange(async (v) => {
          entry.badge = trimBadge(v);
          await this.save();
        });
      });
      row.addText((t) => {
        t.inputEl.addClass("litmus-icon-input");
        t.inputEl.setAttribute("aria-label", `${label} icon`);
        t.setPlaceholder("Icon").setValue(entry.icon);
        t.onChange(async (v) => {
          entry.icon = v.trim();
          await this.save();
        });
      });
      const swap = (j: number) => change(() => ([values[i], values[j]] = [values[j], values[i]]));
      row.addExtraButton((b) =>
        b.setIcon("arrow-up").setTooltip("Move up").setDisabled(i === 0).onClick(() => swap(i - 1)),
      );
      row.addExtraButton((b) =>
        b.setIcon("arrow-down").setTooltip("Move down").setDisabled(i === values.length - 1).onClick(() => swap(i + 1)),
      );
      row.addExtraButton((b) =>
        b.setIcon("trash-2").setTooltip("Delete").onClick(() => change(() => values.splice(i, 1))),
      );
    });

    new Setting(this.containerEl).addButton((b) =>
      b.setButtonText("Add value").onClick(() => change(() => values.push({ value: "", color: "blue", badge: "", icon: "" }))),
    );
  }
}
