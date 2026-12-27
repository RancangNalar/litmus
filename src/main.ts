import { Menu, Plugin, TFile, TFolder, getIconIds } from "obsidian";
import type { MenuItem, TAbstractFile } from "obsidian";
import { Bookmarks } from "./bookmarks-view.ts";
import { OFF, normalizeSettings } from "./data.ts";
import type { BaseChoice, Settings } from "./data.ts";
import { Explorer } from "./explorer.ts";
import { AppearanceModal, ColorModal, FolderSignalModal, WhyModal } from "./modals.ts";
import { OrphansModal } from "./orphans-modal.ts";
import { deleteChoices, moveFile, pathWithAncestors, renameChoices, setAppearance, setBase } from "./paths.ts";
import { countTasks, rowStyle } from "./resolve.ts";
import type { Row } from "./resolve.ts";
import { computeFolderRollups } from "./rollup.ts";
import type { RollupSummary } from "./rollup.ts";
import { LitmusSettingTab } from "./settings.ts";
import { Surfaces } from "./surfaces.ts";
import { Tabs } from "./tabs.ts";
import { ExportModal, FileColorImportModal, ImportModal } from "./transfer-modals.ts";

/** How often ages and due dates are re-evaluated. */
const REFRESH_MS = 5 * 60 * 1000;
/** Renames and deletes arrive one per file, so their saves are gathered for this long. */
const SAVE_DELAY_MS = 200;

/** `setSubmenu` exists in Obsidian but is missing from the public typings. */
type WithSubmenu = MenuItem & { setSubmenu?: () => Menu };

export default class LitmusPlugin extends Plugin {
  settings!: Settings;
  private explorer!: Explorer;
  private bookmarks!: Bookmarks;
  private tabs!: Tabs;
  private surfaces!: Surfaces;
  private iconIds: Set<string> | null = null;
  private rollupCache: Map<string, RollupSummary> | null = null;
  /** The timer of a save that has not been written yet. */
  private pendingSave: number | null = null;

  async onload() {
    this.settings = normalizeSettings(await this.loadData());
    const styleFor = (path: string) => {
      const file = this.app.vault.getAbstractFileByPath(path);
      // The vault root is not a row that can be colored.
      if (!file || !file.parent) return null;
      const now = Date.now();
      const rollup = file instanceof TFolder ? this.getRollup(file.path, now) : null;
      return rowStyle(this.row(file), this.settings, now, (id) => this.knownIcon(id), rollup);
    };
    this.explorer = new Explorer(
      this.app,
      styleFor,
      () => this.settings.indentBand,
      () => this.settings.indentRails,
    );
    this.bookmarks = new Bookmarks(this.app, () => this.settings.colorBookmarks, styleFor);
    this.tabs = new Tabs(this.app, () => this.settings.colorTabs, styleFor);
    this.surfaces = new Surfaces(
      this.app,
      () => this.settings.colorSearch,
      () => this.settings.colorQuickSwitcher,
      styleFor,
      (path) => this.app.vault.getAbstractFileByPath(path) !== null,
    );
    this.addSettingTab(new LitmusSettingTab(this.app, this));
    this.addCommands();
    this.addMenus();

    const { workspace, vault, metadataCache } = this.app;
    this.registerEvent(
      workspace.on("layout-change", () => {
        this.explorer.sync();
        this.bookmarks.sync();
        this.tabs.refreshAll();
        this.surfaces.sync();
      }),
    );
    this.registerEvent(workspace.on("active-leaf-change", () => this.tabs.refreshAll()));
    this.registerEvent(workspace.on("file-open", () => this.tabs.refreshAll()));
    this.registerEvent(
      workspace.on("css-change", () => {
        this.explorer.restyle();
        this.bookmarks.restyle();
        this.tabs.restyle();
        this.surfaces.restyle();
      }),
    );
    this.registerEvent(
      metadataCache.on("changed", (file) => {
        this.rollupCache = null;
        this.refreshFileAndAncestors(file.path);
        this.bookmarks.refreshPath();
        this.tabs.refreshPath();
        this.surfaces.refreshPath();
      }),
    );
    this.registerEvent(
      vault.on("modify", (file) => {
        this.rollupCache = null;
        this.refreshFileAndAncestors(file.path);
        this.bookmarks.refreshPath();
        this.tabs.refreshPath();
        this.surfaces.refreshPath();
      }),
    );
    this.registerEvent(
      vault.on("create", (file) => {
        this.rollupCache = null;
        this.refreshFileAndAncestors(file.path);
      }),
    );
    this.registerEvent(
      workspace.on("window-open", (_wsWin, win) => this.surfaces.observeDocument(win.document)),
    );
    this.registerEvent(
      workspace.on("window-close", (_wsWin, win) => this.surfaces.unobserveDocument(win.document)),
    );
    this.registerEvent(
      vault.on("rename", (file, oldPath) => {
        this.followVault(file, oldPath, file.path);
      }),
    );
    this.registerEvent(
      vault.on("delete", (file) => this.followVault(file, file.path, null)),
    );
    this.registerInterval(
      window.setInterval(() => {
        this.rollupCache = null;
        this.explorer.restyle();
        this.bookmarks.restyle();
        this.tabs.restyle();
        this.surfaces.restyle();
      }, REFRESH_MS),
    );
    workspace.onLayoutReady(() => {
      this.explorer.sync();
      this.bookmarks.sync();
      this.tabs.refreshAll();
      this.surfaces.sync();
    });
    this.registerEvent(workspace.on("quit", (tasks) => tasks.addPromise(this.flushSave())));
    this.register(() => void this.flushSave());
    // Runs on unload, and also stops a late onLayoutReady from leaving anything behind.
    this.register(() => {
      this.explorer.destroy();
      this.bookmarks.destroy();
      this.tabs.destroy();
      this.surfaces.destroy();
    });
  }

  async onExternalSettingsChange() {
    this.settings = normalizeSettings(await this.loadData());
    this.rollupCache = null;
    this.explorer.refreshAll();
    this.bookmarks.refreshAll();
    this.tabs.refreshAll();
    this.surfaces.sync();
  }

  async saveSettings() {
    this.cancelPendingSave();
    this.iconIds = null;
    this.rollupCache = null;
    this.explorer.refreshAll();
    this.bookmarks.refreshAll();
    this.tabs.refreshAll();
    this.surfaces.sync();
    await this.saveData(this.settings);
  }

  private refreshFileAndAncestors(path: string): void {
    this.explorer.refreshPath(this.settings.folderRollup ? pathWithAncestors(path) : [path]);
  }

  private getRollup(folderPath: string, now: number): RollupSummary | null {
    if (!this.settings.folderRollup) return null;
    if (!this.rollupCache) {
      const files = this.app.vault.getFiles().map((f) => this.row(f));
      this.rollupCache = computeFolderRollups(files, this.settings, now);
    }
    return this.rollupCache.get(folderPath) ?? null;
  }

  private cancelPendingSave() {
    if (this.pendingSave !== null) window.clearTimeout(this.pendingSave);
    this.pendingSave = null;
  }

  private async flushSave() {
    if (this.pendingSave === null) return;
    this.cancelPendingSave();
    await this.saveData(this.settings);
  }

  knownIcon(id: string): boolean {
    this.iconIds ??= new Set(getIconIds());
    return this.iconIds.has(id) || this.iconIds.has(`lucide-${id}`);
  }

  row(file: TAbstractFile): Row {
    if (!(file instanceof TFile)) return { path: file.path };
    const cache = this.app.metadataCache.getFileCache(file);
    const frontmatter = cache?.frontmatter;
    const tags = cache?.tags?.map((t) => t.tag);
    const tasks = countTasks(cache?.listItems);
    return { path: file.path, file: { ctime: file.stat.ctime, mtime: file.stat.mtime, frontmatter, tags, tasks } };
  }

  exportSettings() {
    new ExportModal(this.app, this.settings).open();
  }

  importSettings(done?: () => void) {
    new ImportModal(this.app, this.settings, (next) => {
      this.settings = next;
      void this.saveSettings().then(() => done?.());
    }).open();
  }

  importFromFileColor(done?: () => void) {
    new FileColorImportModal(this.app, this.settings, (next) => {
      this.settings = next;
      void this.saveSettings().then(() => done?.());
    }).open();
  }

  manageOrphans(done?: () => void) {
    new OrphansModal(
      this.app,
      () => this.settings,
      (next) => {
        this.settings = next;
        void this.saveSettings().then(() => done?.());
      },
    ).open();
  }

  private async setRows(base: Settings["base"], appearance: Settings["appearance"]) {
    Object.assign(this.settings, { base, appearance });
    await this.saveSettings();
  }

  /**
   * After a rename, or a delete when `to` is null. Memory changes at once, the save follows shortly.
   * Saves only when a record really changed. Always redraws, since inheritance may differ.
   */
  private followVault(target: TAbstractFile, from: string, to: string | null) {
    const { base, appearance, folderSignals } = this.settings;
    let changed: boolean;
    if (target instanceof TFile) {
      // Both records must be visited, hence no `||` between the calls.
      const moved = [moveFile(base, from, to), moveFile(appearance, from, to), moveFile(folderSignals, from, to)];
      changed = moved.includes(true);
    } else {
      const move = <T>(choices: Record<string, T>) =>
        to === null ? deleteChoices(choices, from) : renameChoices(choices, from, to);
      const next = { base: move(base), appearance: move(appearance), folderSignals: move(folderSignals) };
      changed = next.base !== base || next.appearance !== appearance || next.folderSignals !== folderSignals;
      Object.assign(this.settings, next);
    }
    this.rollupCache = null;
    this.explorer.refreshAll();
    this.bookmarks.refreshAll();
    this.tabs.refreshAll();
    this.surfaces.refreshAll();
    // The timer is not restarted, so a long run of events still saves regularly.
    if (changed) this.pendingSave ??= window.setTimeout(() => void this.flushSave(), SAVE_DELAY_MS);
  }

  /** `null` resets: the rows inherit again. */
  private applyChoice(files: TAbstractFile[], choice: BaseChoice | null) {
    const base = setBase(this.settings.base, files.map((f) => f.path), choice);
    void this.setRows(base, this.settings.appearance);
  }

  private pickColor(files: TAbstractFile[], done?: () => void) {
    const current = files.length === 1 ? this.settings.base[files[0].path] : undefined;
    new ColorModal(
      this.app,
      `Base color for ${nameOf(files)}`,
      current,
      (c) => {
        this.applyChoice(files, c);
        done?.();
      },
      this.settings.palette,
    ).open();
  }

  private pickAppearance(files: TAbstractFile[], done?: () => void) {
    const paths = files.map((f) => f.path);
    const own = paths.map((path) =>
      Object.prototype.hasOwnProperty.call(this.settings.appearance, path) ? this.settings.appearance[path] : {},
    );
    new AppearanceModal(this.app, `Appearance for ${nameOf(files)}`, own, (patch) => {
      void this.setRows(this.settings.base, setAppearance(this.settings.appearance, paths, patch)).then(() => done?.());
    }).open();
  }

  private pickFolderSignal(folder: TFolder, done?: () => void) {
    const current = Object.prototype.hasOwnProperty.call(this.settings.folderSignals, folder.path)
      ? this.settings.folderSignals[folder.path]
      : undefined;
    new FolderSignalModal(this.app, `Signal for ${folder.name}`, current, (sig) => {
      const next = new Map(Object.entries(this.settings.folderSignals));
      if (sig === null) next.delete(folder.path);
      else next.set(folder.path, sig);
      this.settings.folderSignals = Object.fromEntries(next);
      void this.saveSettings().then(() => done?.());
    }).open();
  }

  private openPluginSettings() {
    const settingApi = (
      this.app as unknown as { setting?: { open: () => void; openTabById: (id: string) => void } }
    ).setting;
    settingApi?.open();
    settingApi?.openTabById(this.manifest.id);
  }

  private why(file: TAbstractFile) {
    const modal = new WhyModal(
      this.app,
      () => this.row(file),
      () => this.settings,
      {
        changeBase: () => this.pickColor([file], () => modal.refresh()),
        turnBaseOff: () => {
          this.applyChoice([file], OFF);
          modal.refresh();
        },
        resetBase: () => {
          this.applyChoice([file], null);
          modal.refresh();
        },
        changeAppearance: () => this.pickAppearance([file], () => modal.refresh()),
        changeFolderSignal:
          file instanceof TFolder ? () => this.pickFolderSignal(file, () => modal.refresh()) : undefined,
        openSettings: () => {
          modal.close();
          this.openPluginSettings();
        },
      },
      file instanceof TFolder ? () => this.getRollup(file.path, Date.now()) : undefined,
    );
    modal.open();
  }

  private addCommands() {
    const forActiveNote = (id: string, name: string, run: (file: TFile) => void) =>
      this.addCommand({
        id,
        name,
        checkCallback: (checking) => {
          const file = this.app.workspace.getActiveFile();
          if (!file) return false;
          if (!checking) run(file);
          return true;
        },
      });
    forActiveNote("set-base-color", "Set base color for active note", (f) => this.pickColor([f]));
    forActiveNote("set-appearance", "Set appearance for active note", (f) => this.pickAppearance([f]));
    forActiveNote("why-this-color", "Why this color? for active note", (f) => this.why(f));
    this.addCommand({ id: "export-settings", name: "Export settings", callback: () => this.exportSettings() });
    this.addCommand({ id: "import-settings", name: "Import settings", callback: () => this.importSettings() });
    this.addCommand({ id: "import-file-color", name: "Import from File Color", callback: () => this.importFromFileColor() });
    this.addCommand({ id: "manage-orphans", name: "Manage orphaned paths", callback: () => this.manageOrphans() });
  }

  private addMenus() {
    const fill = (menu: Menu, files: TAbstractFile[]) => {
      const item = (title: string, icon: string, run: () => void) =>
        menu.addItem((i) => i.setTitle(title).setIcon(icon).onClick(run));
      item("Set base color", "palette", () => this.pickColor(files));
      item("Turn base color off", "ban", () => this.applyChoice(files, OFF));
      item("Reset base color", "rotate-ccw", () => this.applyChoice(files, null));
      item("Appearance", "paintbrush", () => this.pickAppearance(files));
      if (files.length === 1 && files[0] instanceof TFolder) {
        const folder = files[0];
        item("Folder signal", "activity", () => this.pickFolderSignal(folder));
      }
      if (files.length === 1) item("Why this color?", "help-circle", () => this.why(files[0]));
    };
    const add = (menu: Menu, selected: TAbstractFile[]) => {
      // The vault root has no parent and cannot be colored.
      const files = selected.filter((f) => f instanceof TFile || (f instanceof TFolder && f.parent));
      if (files.length === 0) return;
      menu.addItem((entry: WithSubmenu) => {
        entry.setTitle("Litmus").setIcon("palette");
        if (entry.setSubmenu) return fill(entry.setSubmenu(), files);
        // Without submenu support, the entry opens the same items as a second menu.
        entry.onClick((event) => {
          const next = new Menu();
          fill(next, files);
          const target = event.target as HTMLElement;
          const { left, bottom } = target.getBoundingClientRect();
          const at = "clientX" in event ? { x: event.clientX, y: event.clientY } : { x: left, y: bottom };
          next.showAtPosition(at, target.ownerDocument);
        });
      });
    };
    this.registerEvent(this.app.workspace.on("file-menu", (menu, file) => add(menu, [file])));
    this.registerEvent(this.app.workspace.on("files-menu", (menu, files) => add(menu, files)));
  }
}

const nameOf = (files: TAbstractFile[]) => (files.length === 1 ? files[0].name : `${files.length} items`);
