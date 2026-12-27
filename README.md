# Litmus

> Left says where it belongs. Right says how it is doing.

Litmus is an Obsidian plugin that gives each File Explorer row, open tab, bookmark, Quick Switcher suggestion, and Search result two colors. The left is your project color. The right follows a live property, tag, date, task count, or file age.

![Litmus running in Obsidian 1.16.2 dark theme with indent-aware color bands, colored subtree rails, folder signal roll-ups, and matching open tab pills.](docs/images/indent-tabs-dark.png)

<details>
<summary>Light theme</summary>

![Litmus running in Obsidian 1.16.2 light theme with indent-aware color bands, colored subtree rails, folder signal roll-ups, and matching open tab pills.](docs/images/indent-tabs-light.png)

</details>

## What the colors mean

- **Base (left):** a color you choose for a file or folder (or match automatically with path rules). Everything inside a folder follows it.
- **Signal (right):** shows live note state using **Last modified**, **Created**, **Date property** (such as `due`), **Value property** (such as `status`), **Tag** (frontmatter and inline `#tags`, with optional nested matching), or **Unchecked tasks** (open count from Obsidian's metadata cache).
- **Fallback and per-folder signals:** override the signal for any folder from its right-click menu, or set a vault fallback signal when the primary signal finds no match.
- **Folder signal roll-up:** optional indicator showing the highest-priority actionable signal inside a folder (for example, `!` when a descendant note is blocked or overdue).
- **Badge:** an optional short mark (up to 3 characters), so state does not depend on color alone.

## Color a folder once (or automate with rules)

Right-click a folder, then choose **Litmus > Set base color**.

- **Indent-aware color bands:** row backgrounds and stripes start at each item's tree nesting level instead of the far left edge, making hierarchy easy to scan (toggleable in Settings).
- **Subtree indent rails and depth fade:** optional colored vertical guide lines for colored folders and optional gentle tint softening per nesting level.
- **Linked named palette:** define reusable named swatches (for example, `Clients: #3a7bd5`) so updating a swatch hex updates every linked folder and rule at once.
- **Filename and path auto-base rules:** ordered glob rules (such as `Clients/*`, `**/Archive`, or `*_draft.md`) for folders, files, or both. Manual choices and `Off` always override rules.

![Coloring a folder from the right-click menu. The notes inside take the same color.](docs/images/menu.gif)

<details>
<summary>The same in a light theme</summary>

![Coloring a folder from the right-click menu in a light theme](docs/images/menu-light.gif)

</details>

## Preview changes before saving

When editing value or tag lists in Settings, Litmus drafts your edits and previews which notes will be added, changed, or removed before you click **Apply changes**.

![The settings list, with a color, badge and icon for each status value](docs/images/settings.png)

## Pick a look

Use a background, a top or bottom stripe, or just the text, each soft or bold. Set a vault default, optionally choose a separate default for folders, and override any file or folder individually. A row with only one color can fade out or be filled solid.

![Every look in a light and a dark theme](docs/images/looks.png)

## Beyond the File Explorer

Litmus carries the same colors (all individually toggleable in Settings) to:

- **Open tabs:** colored edge-to-edge while preserving Obsidian's curved active-tab ears, with inline badges.
- **Bookmarks:** colored by matching bookmarked files and folders by tree position, failing safely if the pane layout changes.
- **Quick Switcher and Search:** file suggestions and search headings match the File Explorer (including duplicate note names across folders) while non-file modals (such as the Command Palette) stay untouched.

![Litmus coloring Search results, open tabs, and File Explorer rows in Obsidian 1.16.2.](docs/images/store/03-surfaces.png)

## Add icons if you like

Icons are optional and off by default. Litmus picks one from the matching value/tag entry, a word in the name, or the file type. They work with or without colors.

## Ask why and take action

**Why this color?** explains the source of both colors, folder overrides, fallback signals, matching auto-base rules, and roll-ups. Inline quick action buttons let you change the base color, turn it off, reset, change appearance, change folder signal, or jump to Settings directly from the dialog.

![Actionable Why this color dialog in Obsidian 1.16.2.](docs/images/why.png)

## Safe, portable, and light

- Notes are never modified. Your choices live in the plugin's settings.
- There are no network calls and zero runtime dependencies.
- Export and import Litmus settings as JSON (with or without file and folder choices).
- **Import from File Color:** migrate palettes and assignments from File Color's `data.json` with preview and missing-path reporting.
- **Orphaned paths cleanup:** find, relink, or prune stored choices whose files or folders moved outside Obsidian.

## Install

Litmus needs Obsidian 1.13 or later.

1. Download `main.js`, `manifest.json` and `styles.css` from the latest release.
2. Put them in `.obsidian/plugins/litmus/` inside your vault.
3. In Obsidian, open **Settings > Community plugins** and turn on Litmus.

## FAQ

### How do colors work with subfolders?

A folder's base color passes down to everything inside it, at any depth. Manual choices and `Off` override auto-base rules, and the nearest choice wins:

```
Work            blue (chosen)
  Plan.md       blue
  Client        green (chosen)
    Brief.md    green
    Drafts      green
  Old           off
    Notes.md    no base color
```

### Does Litmus change my notes?

No. Your choices are saved in the plugin's own settings.

## Develop

```
npm install
npm test
npm run build
npm run lint      # the checks Obsidian runs on community plugins
npm run gallery   # redraws docs/images/looks.png
npm run media     # redraws the illustrations and GIFs
npm run bench     # times painting, renames and deletes
```

Builds are copied into `demo-vault`. Set `OBSIDIAN_PLUGIN_DIR` in `.env.local` to deploy elsewhere.

## License

[MIT](LICENSE)
