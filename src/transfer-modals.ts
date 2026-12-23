import { Modal, Platform, Setting } from "obsidian";
import type { App } from "obsidian";
import type { Settings } from "./data.ts";
import { applyImport, parseExport, serializeSettings, summarizeImport } from "./transfer.ts";
import type { Counts, ImportMode, Imported } from "./transfer.ts";

const FILE_NAME = "litmus-settings.json";

const SETTING_NAMES: Partial<Record<keyof Settings, string>> = {
  signal: "signal",
  freshColor: "fresh color",
  staleColor: "stale color",
  overdueColor: "overdue color",
  soonColor: "soon color",
  ageDays: "days until stale",
  soonDays: "soon window",
  dateProperty: "date property",
  valueProperty: "value property",
  values: "value list",
  fill: "default fill",
  strength: "default strength",
  autoIcons: "automatic icons",
  singleColor: "single color rows",
  tint: "tint strength",
};

export class ExportModal extends Modal {
  private settings: Settings;

  constructor(app: App, settings: Settings) {
    super(app);
    this.settings = settings;
  }

  onOpen() {
    this.setTitle("Export settings");
    let includeRows = true;
    let status: HTMLElement | null = null;
    const say = (text: string) => status?.setText(text);
    const json = () => serializeSettings(this.settings, includeRows);

    new Setting(this.contentEl)
      .setName("Include file and folder choices")
      .setDesc("These contain your file and folder names. Turn off before sharing.")
      .addToggle((t) => t.setValue(includeRows).onChange((v) => (includeRows = v)));

    const buttons = new Setting(this.contentEl);
    buttons.addButton((b) =>
      b
        .setButtonText("Copy to clipboard")
        .setCta()
        .onClick(async () => {
          const clipboard = this.contentEl.ownerDocument.defaultView?.navigator.clipboard;
          try {
            if (!clipboard) throw new Error("No clipboard");
            await clipboard.writeText(json());
            say("Copied.");
          } catch {
            say("Could not copy to the clipboard.");
          }
        }),
    );
    // Mobile apps cannot save a download, so only the clipboard is offered there.
    if (Platform.isDesktopApp) {
      buttons.addButton((b) => b.setButtonText("Save as file").onClick(() => this.save(json())));
    }
    status = this.contentEl.createDiv({ attr: { role: "status" } });
  }

  onClose() {
    this.contentEl.empty();
  }

  private save(json: string) {
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const link = this.contentEl.createEl("a", { href: url, attr: { download: FILE_NAME } });
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function counts(label: string, { added, changed, removed }: Counts): string {
  return `${label}: ${added} added, ${changed} changed, ${removed} removed.`;
}

export class ImportModal extends Modal {
  private settings: Settings;
  private apply: (next: Settings) => void;

  constructor(app: App, settings: Settings, apply: (next: Settings) => void) {
    super(app);
    this.settings = settings;
    this.apply = apply;
  }

  onOpen() {
    this.setTitle("Import settings");
    const text = this.contentEl.createEl("textarea", {
      cls: "litmus-import",
      attr: { "aria-label": "Exported JSON", placeholder: "Paste exported JSON here", rows: "8" },
    });
    const file = this.contentEl.createEl("input", {
      type: "file",
      attr: { accept: ".json,application/json", "aria-label": "Choose an export file" },
    });
    new Setting(this.contentEl).addButton((b) =>
      b
        .setButtonText("Review")
        .setCta()
        .onClick(() => this.review(text.value, summary)),
    );
    const summary = this.contentEl.createDiv({ attr: { role: "status" } });

    // A summary only stays while the text it describes is unchanged.
    text.addEventListener("input", () => summary.empty());
    file.addEventListener("change", async () => {
      const chosen = file.files?.[0];
      if (!chosen) return;
      text.value = await chosen.text();
      this.review(text.value, summary);
    });
  }

  onClose() {
    this.contentEl.empty();
  }

  private review(json: string, into: HTMLElement) {
    into.empty();
    const parsed = parseExport(json);
    if (!parsed.ok) {
      into.createEl("p", { text: parsed.error });
      return;
    }
    this.offer(into, parsed.data, "merge", "Merge", "Adds to your settings. Imported values win.");
    this.offer(into, parsed.data, "replace", "Replace", "Replaces your settings with the imported ones.");
  }

  private offer(into: HTMLElement, data: Imported, mode: ImportMode, label: string, description: string) {
    const exists = (path: string) => this.app.vault.getAbstractFileByPath(path) !== null;
    const s = summarizeImport(this.settings, data, mode, exists);
    new Setting(into)
      .setName(label)
      .setDesc(description)
      .addButton((b) => {
        b.setButtonText(label).onClick(() => {
          this.close();
          this.apply(applyImport(this.settings, data, mode));
        });
        if (mode === "replace") b.setWarning();
      });
    const list = into.createEl("ul");
    list.createEl("li", { text: counts("Files and folders", s.rows) });
    list.createEl("li", { text: counts("Value entries", s.values) });
    list.createEl("li", {
      text: s.settings.length ? `Settings that change: ${s.settings.map((key) => SETTING_NAMES[key] ?? key).join(", ")}.` : "No other settings change.",
    });
    list.createEl("li", { text: `Imported paths missing in this vault: ${s.missing}.` });
  }
}
