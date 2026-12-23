# Litmus

> Left says where it belongs. Right says how it is doing.

Litmus is an Obsidian plugin that gives each File Explorer row two colors. The left is your project color. The right follows a property of the note, such as its status or due date.

![A note is marked blocked, moved to another project, then marked done. Its right side turns red, its left side changes with the project, then its right side turns green. Shown in dark and light themes.](docs/images/hero.gif)

*Except for the settings, pictures on this page are illustrations drawn with the plugin's own code, not Obsidian screenshots. They use a stronger tint than the default. Your theme will look different.*

## What the colors mean

![A file list with labels for the base color, inherited color, signal color and badge](docs/images/overview.png)

- **Base (left):** a color you choose for a file or folder. Everything inside a folder follows it.
- **Signal (right):** for notes only. It can show when the note was last modified (default) or created, a date property such as `due`, or a value property such as `status`.
- **Badge:** an optional short mark, so a status does not depend on color alone.

## Color a folder once

Right-click a folder, then choose **Litmus > Set base color**.

![Coloring a folder from the right-click menu. The notes inside take the same color.](docs/images/menu.gif)

<details>
<summary>The same in a light theme</summary>

![Coloring a folder from the right-click menu in a light theme](docs/images/menu-light.gif)

</details>

## Choose what the right side shows

Pick a property in the settings, then give each value a color, a badge and an icon. Drag values to change which one wins.

![The settings list, with a color, badge and icon for each status value](docs/images/settings.png)

## Pick a look

Use a background, a top or bottom stripe, or just the text, each soft or bold. Set a default for the vault, then change it for any file or folder. A row with only one color can fade out or be filled solid.

![Every look in a light and a dark theme](docs/images/looks.png)

<details>
<summary>Compare dark and light themes up close</summary>

![The same file list in dark and light themes, as a soft and bold background and as soft and bold text](docs/images/themes.png)

</details>

## Add icons if you like

Icons are optional and off by default. Litmus picks one from the matching value, a word in the name, or the file type. They work with or without colors.

![A file list with automatic icons off and on](docs/images/icons.png)

## Ask why

**Why this color?** explains where each color on a row comes from.

![The Why this color? dialog, naming the source of the base and signal colors](docs/images/why.png)

## Safe and light

- Notes are never modified. Your choices live in the plugin's settings.
- There are no network calls.
- Export your settings as JSON, with or without your file and folder choices, and import them in another vault.

## Install

Litmus needs Obsidian 1.13 or later.

1. Download `main.js`, `manifest.json` and `styles.css` from the latest release.
2. Put them in `.obsidian/plugins/litmus/` inside your vault.
3. In Obsidian, open **Settings > Community plugins** and turn on Litmus.

## FAQ

### How do colors work with subfolders?

A folder's base color passes down to everything inside it, at any depth. The nearest choice wins, so a subfolder can have its own color:

```
Work            blue (chosen)
  Plan.md       blue
  Client        green (chosen)
    Brief.md    green
    Drafts      green
  Old           off
    Notes.md    no base color
```

- **Turn base color off** stops the color for that folder and everything inside it. You can still color something deeper.
- **Reset base color** removes the folder's own choice, so it follows its parent again.
- Background, stripe or text, and soft or bold, pass down the same way.

### What happens when I move or rename a folder?

A color you chose for it moves with it. If it only inherited its color, it takes the color of its new parent.

### Does a folder show the status of the notes inside it?

No. Only notes have a signal color. A blocked note inside a closed folder does not change the folder.

### Why is my note this color?

Right-click it and choose Litmus, then "Why this color?". It says where each end of the gradient comes from, including which folder a base color is inherited from.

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

`gallery`, `media` and `bench` run in headless Edge or Chrome. Set `BROWSER_PATH` if neither is found.

Builds are copied into `demo-vault`. Set `OBSIDIAN_PLUGIN_DIR` in `.env.local` to deploy elsewhere.

## License

[MIT](LICENSE)
