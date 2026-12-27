import { FuzzySuggestModal, Modal, Setting, TFolder } from "obsidian";
import type { App, TAbstractFile } from "obsidian";
import { resolveColorToken } from "./data.ts";
import type { Settings } from "./data.ts";
import { swatch } from "./modals.ts";
import { findOrphans, pruneOrphans, relinkOrphan } from "./orphans.ts";
import type { OrphanEntry } from "./orphans.ts";

class PathPickerModal extends FuzzySuggestModal<TAbstractFile> {
  private onPick: (path: string) => void;

  constructor(app: App, onPick: (path: string) => void) {
    super(app);
    this.onPick = onPick;
    this.setPlaceholder("Choose the replacement file or folder...");
  }

  getItems(): TAbstractFile[] {
    return this.app.vault.getAllLoadedFiles().filter((f) => !(f instanceof TFolder) || f.parent !== null);
  }

  getItemText(item: TAbstractFile): string {
    return item.path;
  }

  onChooseItem(item: TAbstractFile): void {
    this.onPick(item.path);
  }
}

export class OrphansModal extends Modal {
  private getSettings: () => Settings;
  private apply: (next: Settings) => void;

  constructor(app: App, getSettings: () => Settings, apply: (next: Settings) => void) {
    super(app);
    this.getSettings = getSettings;
    this.apply = apply;
  }

  onOpen(): void {
    this.setTitle("Orphaned paths");
    this.render();
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private render(): void {
    this.contentEl.empty();
    const settings = this.getSettings();
    const orphans = findOrphans(settings, (path) => this.app.vault.getAbstractFileByPath(path) !== null);
    if (orphans.length === 0) {
      this.contentEl.createEl("p", { text: "No orphaned paths found. Every stored choice points to an existing file or folder." });
      return;
    }

    new Setting(this.contentEl)
      .setName(`${orphans.length} missing path${orphans.length === 1 ? "" : "s"}`)
      .setDesc("Relink each choice to a moved file or folder, or remove it.")
      .addButton((b) =>
        b
          .setButtonText("Remove all")
          .setDestructive()
          .onClick(() => {
            this.apply(pruneOrphans(this.getSettings(), orphans.map((o) => o.path)));
            this.render();
          }),
      );

    for (const entry of orphans) this.renderRow(entry);
  }

  private renderRow(entry: OrphanEntry): void {
    const parts: string[] = [];
    if (entry.hasBase && entry.base) parts.push(`base: ${entry.base}`);
    if (entry.hasAppearance && entry.appearance) {
      const ov: string[] = [];
      if (entry.appearance.fill) ov.push(`fill: ${entry.appearance.fill}`);
      if (entry.appearance.strength) ov.push(`strength: ${entry.appearance.strength}`);
      if (ov.length) parts.push(ov.join(", "));
    }
    if (entry.hasFolderSignal && entry.folderSignal) parts.push(`signal: ${entry.folderSignal}`);
    const row = new Setting(this.contentEl).setName(entry.path).setDesc(parts.join(" | "));
    if (entry.base && entry.base !== "off") {
      const resolved = resolveColorToken(entry.base, this.getSettings().palette);
      if (resolved) swatch(row.nameEl, { color: resolved });
    }
    row.addButton((b) =>
      b.setButtonText("Relink").onClick(() => {
        new PathPickerModal(this.app, (newPath) => {
          this.apply(relinkOrphan(this.getSettings(), entry.path, newPath));
          this.render();
        }).open();
      }),
    );
    row.addButton((b) =>
      b.setButtonText("Remove").onClick(() => {
        this.apply(pruneOrphans(this.getSettings(), [entry.path]));
        this.render();
      }),
    );
  }
}
