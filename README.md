# Litmus

> Left says where it belongs. Right says how it is doing.

An Obsidian plugin that gives File Explorer rows a soft gradient.

![Litmus looks in a light and a dark theme: one color solid, one color fade and two colors as background, stripe and text, soft and bold, then icons only, color only and both](docs/images/looks.png)

*A rendered illustration made from the plugin's drawing code with `npm run gallery`, not an Obsidian screenshot. Your theme will look different.*

- **Base (left):** a color you choose for a file or folder. Folders pass it down. Turn it off or reset it from the Explorer menu.
- **Signal (right):** files only. Last modified (default), created, a date property such as `due`, or a value property such as `status`, with optional badges.
- **Appearance:** background, top stripe, bottom stripe or text, soft or bold. Set a vault default, override it per file or folder.
- **One color only:** a row with just a base or just a signal color fades the other end out (default), or is filled solid. Set by "Single color rows".
- **Automatic icons:** optional, from the matching value, a word in the name, or the file type. Off by default. Icons and colors work with or without each other.
- **Why this color?** names the source of both ends, the fill and the strength.
- **Export and import:** settings as JSON, with or without file and folder choices.

Menu entries sit under one "Litmus" item in the File Explorer menu.

Notes are never modified, and there are no network calls. All state lives in the plugin settings.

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
npm run gallery   # redraws docs/images/looks.png
npm run bench     # times painting, renames and deletes
```

`gallery` and `bench` run in headless Edge or Chrome. Set `BROWSER_PATH` if neither is found.

Builds are copied into `demo-vault`. Set `OBSIDIAN_PLUGIN_DIR` in `.env.local` to deploy elsewhere.

## License

[MIT](LICENSE)
