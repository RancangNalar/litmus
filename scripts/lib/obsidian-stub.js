// Just enough of the `obsidian` module to run the plugin's real code in a plain browser page.
import * as lucide from "lucide-static";

const pascal = (id) => id.replace(/(^|-)(\w)/g, (_, __, c) => c.toUpperCase());
const kebab = (name) => name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/([A-Za-z])(\d)/g, "$1-$2").toLowerCase();
const ids = Object.keys(lucide).map((name) => `lucide-${kebab(name)}`);

// Obsidian adds this helper to every element.
HTMLElement.prototype.createSpan = function ({ cls, text } = {}) {
  const span = this.appendChild(this.ownerDocument.createElement("span"));
  if (cls) span.className = cls;
  if (text) span.textContent = text;
  return span;
};

// And these to the page itself: they make an element without placing it.
globalThis.createEl = (tag, { cls, text, attr = {} } = {}) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text) el.textContent = text;
  for (const [name, value] of Object.entries(attr)) el.setAttribute(name, value);
  return el;
};
globalThis.createSpan = (options) => globalThis.createEl("span", options);

export function setIcon(el, id) {
  const svg = lucide[pascal(id.replace(/^lucide-/, ""))];
  el.innerHTML = svg ?? "";
  el.firstElementChild?.classList.add("svg-icon");
}
export const getIconIds = () => ids;

export class TAbstractFile {}
export class TFile extends TAbstractFile {}
export class TFolder extends TAbstractFile {}
export class FileView {}

export class Plugin {
  constructor(app, data) {
    this.app = app;
    this.data = data;
    this.saves = 0;
    this.savedBytes = 0;
    this.saved = "";
    this.cleanups = [];
  }
  async loadData() {
    return this.data;
  }
  // Obsidian writes the data as JSON, so serializing is part of the cost.
  async saveData(data) {
    this.saved = JSON.stringify(data, null, 2);
    this.saves++;
    this.savedBytes += this.saved.length;
  }
  register(cleanup) {
    this.cleanups.push(cleanup);
  }
  registerEvent() {}
  registerInterval() {}
  addSettingTab() {}
  addCommand() {}
  unload() {
    for (const cleanup of this.cleanups.splice(0)) cleanup();
  }
}

// The rest lets the real modals and the real settings tab draw themselves, for the media scripts.
const add = (parent, tag, { cls, text } = {}) => {
  const el = parent.appendChild(parent.ownerDocument.createElement(tag));
  if (cls) el.className = cls;
  if (text) el.textContent = text;
  return el;
};
Object.assign(HTMLElement.prototype, {
  createEl(tag, options) {
    return add(this, tag, options);
  },
  createDiv(options) {
    return add(this, "div", options);
  },
  addClass(name) {
    this.classList.add(name);
  },
  empty() {
    this.replaceChildren();
  },
});

export class PluginSettingTab {
  constructor(app, plugin) {
    this.app = app;
    this.plugin = plugin;
    this.containerEl = document.createElement("div");
  }
}

export class Modal {
  /** The modal opened last. */
  static opened = null;
  constructor(app) {
    this.app = app;
    this.titleEl = document.createElement("div");
    this.titleEl.className = "modal-title";
    this.contentEl = document.createElement("div");
    this.contentEl.className = "modal-content";
  }
  setTitle(title) {
    this.titleEl.textContent = title;
  }
  open() {
    Modal.opened = this;
    this.onOpen();
  }
  close() {}
}

/** An object whose every method returns itself, plus the given ones. */
function control(extra) {
  const self = { ...extra };
  for (const name of ["onChange", "onClick", "setPlaceholder", "setTooltip", "setDynamicTooltip", "setLimits", "setCta"]) {
    self[name] ??= () => self;
  }
  return self;
}

export class Setting {
  constructor(container) {
    this.settingEl = add(container, "div", { cls: "setting-item" });
    const info = add(this.settingEl, "div", { cls: "setting-item-info" });
    this.nameEl = add(info, "div", { cls: "setting-item-name" });
    this.descEl = add(info, "div", { cls: "setting-item-description" });
    this.controlEl = add(this.settingEl, "div", { cls: "setting-item-control" });
  }
  setName(name) {
    this.nameEl.textContent = name;
    return this;
  }
  setDesc(desc) {
    this.descEl.textContent = desc;
    return this;
  }
  setHeading() {
    this.settingEl.classList.add("setting-item-heading");
    return this;
  }
  setClass(name) {
    this.settingEl.classList.add(name);
    return this;
  }
  addText(build) {
    const inputEl = add(this.controlEl, "input");
    const self = control({
      inputEl,
      setPlaceholder: (v) => ((inputEl.placeholder = v), self),
      setValue: (v) => (inputEl.setAttribute("value", v), self),
    });
    build(self);
    return this;
  }
  addDropdown(build) {
    const select = add(this.controlEl, "select", { cls: "dropdown" });
    const self = control({
      addOption: (value, name) => ((add(select, "option", { text: name }).value = value), self),
      setValue: (v) => {
        for (const option of select.options) option.toggleAttribute("selected", option.value === v);
        return self;
      },
    });
    build(self);
    return this;
  }
  addButton(build) {
    const buttonEl = add(this.controlEl, "button");
    const self = control({ buttonEl, setButtonText: (v) => ((buttonEl.textContent = v), self) });
    build(self);
    return this;
  }
  addToggle(build) {
    const box = add(this.controlEl, "div", { cls: "checkbox-container" });
    const self = control({ setValue: (v) => (box.classList.toggle("is-enabled", v), self) });
    build(self);
    return this;
  }
  addSlider(build) {
    const input = add(this.controlEl, "input", { cls: "slider" });
    input.type = "range";
    const self = control({
      setLimits: (min, max) => (Object.assign(input, { min, max }), self),
      setValue: (v) => (input.setAttribute("value", v), self),
    });
    build(self);
    return this;
  }
  addExtraButton(build) {
    const el = add(this.controlEl, "div", { cls: "clickable-icon" });
    const self = control({
      setIcon: (id) => (setIcon(el, id), self),
      setDisabled: (off) => (el.classList.toggle("is-disabled", off), self),
    });
    build(self);
    return this;
  }
}

export class Menu {}
export class MenuItem {}
export class FuzzySuggestModal extends Modal {}
export const Platform = { isDesktopApp: true };
