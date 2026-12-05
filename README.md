# Let It Snow ❄️

A plugin for [Obsidian](https://obsidian.md) that adds subtle falling snow over the interface. The snow slowly piles up in a thin layer along the bottom edge of the window.

- **Sweep it away**: move your cursor through the snow and it scatters in the direction you move.
- **Build snowmen**: hold `Alt` and drag along the snow. A snowball rolls and grows as it picks up snow. Release it and it stays where it is. Roll another one and release it over the first to stack it on top. Three balls make a finished snowman with a carrot nose and twig arms.
- **Knock a snowman down**: `Alt` + right-click on it.
- Snowmen are saved between restarts; the snow layer is not.

## Mobile

On phones and tablets the plugin shows only the falling snow and the snow layer:

- sweeping and snowmen are turned off, so the plugin never gets in the way of touch controls;
- snowmen built on desktop are not shown, but they stay saved and are still there on desktop;
- the animation always runs in power saving mode (30 frames per second);
- desktop-only settings and the "Remove all snowmen" command are hidden.

## Commands

- `Let It Snow: Toggle snow` (the snowflake button in the left ribbon does the same)
- `Let It Snow: Melt the snow`
- `Let It Snow: Remove all snowmen` (desktop only)

## Settings

Snowfall density, visibility, snow depth, accumulation speed, wind, cursor sweeping and shovel size, and the snowman key (`Alt` / `Shift` / `Ctrl`).

**Power saving** (off by default) limits the animation to 30 frames per second and pauses it while the Obsidian window is not focused. The plugin is light either way, but this helps on battery or with high refresh rate monitors.

> Some Linux window managers capture `Alt` + drag. If snowballs don't roll, pick a different key in the settings.

## Installation

### From the community plugin browser

*Settings → Community plugins → Browse*, search for **Let It Snow**, then install and enable it.

### Manually

Download `main.js`, `manifest.json` and `styles.css` from the [latest release](../../releases/latest) and put them in `<your vault>/.obsidian/plugins/let-it-snow/`. Then enable the plugin under *Settings → Community plugins*.

### Beta versions via BRAT

Install [BRAT](https://github.com/TfTHacker/obsidian42-brat) and add this repository's URL to it.

## Development

```bash
npm install
npm run dev     # watch mode, rebuilds main.js on every change
npm run build   # type check + production build
```

To try the plugin in Obsidian, symlink this folder into a vault (preferably a test vault):

```bash
ln -s "$PWD" /path/to/vault/.obsidian/plugins/let-it-snow
```

Then enable **Let It Snow** under *Settings → Community plugins*. After each rebuild, reload the plugin (toggle it off and on) or use the [Hot Reload](https://github.com/pjeby/hot-reload) plugin.

### Project structure

| File | Contents |
| --- | --- |
| `src/main.ts` | Plugin class: commands, event handlers, saving data |
| `src/snow.ts` | `SnowEngine`: canvas, snowflakes, snow layer (height map), sweeping, snowballs and snowmen |
| `src/settings.ts` | Default settings and the settings tab |
| `styles.css` | Styles for the canvas overlay |
| `manifest.json` | Plugin metadata for Obsidian |

### How it works

- A `<canvas>` with `pointer-events: none` covers the whole window, so it never blocks clicks. The mouse is tracked on `window`, and events are intercepted (in the capture phase) only while the snowman key is held.
- The snow layer is an array of heights in 3px columns. Each snowflake that lands adds a little height, and every frame neighbouring columns slide into each other so the slopes stay gentle.
- Snow kicked up by the cursor becomes particles that fall back down and settle into the snow again.

### Releasing

Releases are built by GitHub Actions (`.github/workflows/release.yml`).

1. Update `minAppVersion` in `manifest.json` if needed.
2. Bump the version. This updates `package.json`, `manifest.json` and `versions.json`, and creates a commit and a tag without the `v` prefix (see `.npmrc`):
   ```bash
   npm version patch   # or minor / major
   ```
3. Push the commit and the tag:
   ```bash
   git push --follow-tags
   ```
4. The workflow checks that the tag matches the manifest version, builds the plugin and creates a **draft** release with `main.js`, `manifest.json` and `styles.css`. Open it on GitHub, add release notes if you like, and click **Publish release**.

### Submitting to the Community directory

This is a one-time step after the first release is published. Later updates only need a new release.

1. Make sure `manifest.json` is committed to the default branch: the directory reads it from there.
2. Sign in at [community.obsidian.md](https://community.obsidian.md), connect your GitHub account and add the plugin from its repository.
3. The directory reviews the plugin automatically (manifest, releases, source code, build verification) and shows anything that needs fixing. Fix the issues and publish a new release with a bumped version.

Before submitting, you can preview the review:

- run the checks locally with the official [ESLint plugin](https://github.com/obsidianmd/eslint-plugin);
- after the entry is added, use **Review branch** on its management page to scan any branch, tag or commit without making a release.

The scanner builds the plugin with `npm run build`, so keep that the production build command.

Current rules: [Submit your plugin](https://docs.obsidian.md/Plugins/Releasing/Submit+your+plugin), [Developer policies](https://docs.obsidian.md/community-directory/developer-policies), [Submission requirements](https://docs.obsidian.md/community-directory/submission-requirements-for-plugins), [Plugin guidelines](https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines).

## License

[MIT](LICENSE)
