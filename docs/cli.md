# CLI (`@gracesoft/lectern-cli`)

Start a new project with the scaffolder (see [create-lectern](../packages/create-lectern/README.md)):

```sh
npm create lectern@latest my-talks
```

Or add the CLI to an existing project:

```sh
npm i -D @gracesoft/lectern-cli
npx lectern help
```

## Project layout

```
lectern.config.ts        optional: project settings (also .mts, .js, .mjs, .json)
themes/                  shared themes (tokens only)
assets/                  shared images and fonts
decks/
  keynote/deck.json      one folder per deck (deck.json wins over deck.md)
  keynote/assets/        deck-local files override shared files with the same name
  lightning/deck.md
```

A single-deck project is just a project with one folder in `decks/`.

## Config

```ts
// lectern.config.ts
import { defineConfig } from '@gracesoft/lectern-cli';

export default defineConfig({
  title: 'My talks', // index page title
  meta: { theme: 'gracesoft', aspect: '16:9', author: 'Me' }, // project defaults
  features: { counter: { format: 'h.v/total' } },
  decks: {
    'board-update': { encrypt: true, stripNotes: false },
    keynote: { stripNotes: true },
  },
});
```

The cascade is **project config → deck `meta`/`features` → slide settings**. Later levels win.

## Commands

| Command                                                                                | What it does                                                                                                                                      |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lectern dev [--port 4321] [--host 127.0.0.1]`                                         | Builds every deck into `.lectern/dev`, serves it with the production CSP, and reloads open pages when decks, themes, assets or config change      |
| `lectern build [--deck <slug>] [--out <dir>] [--strip-notes] [--encrypt] [--no-index]` | Writes `dist/<slug>/index.html` plus runtime, CSS and assets for each deck, and `dist/index.html` when there is more than one deck                |
| `lectern new deck <name> [--template <t>] [--format json\|md] [--theme <t>]`           | Creates `decks/<slug>/` from a starter template. Refuses duplicates                                                                               |
| `lectern validate [--deck <slug>]`                                                     | Schema, style-path rules, path traversal, missing files, remote URLs, theme lint, contrast and secrets. Exits `1` on errors, `0` on warnings only |
| `lectern convert <deck.md> [--out <file>] [--force]`                                   | One-way Markdown → JSON upgrade (the JSON renders identically)                                                                                    |

Exit codes: `0` success, `1` errors, `2` usage errors.

## Output

Each built deck is static. `index.html` (no inline scripts or styles, strict CSP `<meta>`), `lectern.js` (classic script), `lectern.css`, `page.css`, `themes/` and `assets/`. It opens straight from disk (`file://`) or on any static host. To host behind a CSP header, use:

```
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob:; font-src 'self';
connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'
```

(`blob:` is only needed for encrypted decks with images.)
