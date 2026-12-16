# GraceSoft Lectern

GraceSoft's own slide builder for developers. You write slides as data (JSON or Markdown), get a static deck you can open from disk or host anywhere, and present it with a synced speaker view.

Lectern isn't published to npm. Build it from a clone, then create a project next to it:

```sh
git clone https://github.com/gsDavina/gracesoft-lectern.git lectern
cd lectern
pnpm install
pnpm build
pnpm pack:local
cd ..

node lectern/packages/create-lectern/bin/create-lectern.js my-talks
cd my-talks
npm install
npm run dev
```

`pnpm pack:local` writes the packages as tarballs to `lectern/packs/`, and the new project depends on them through `file:` paths. To update Lectern later, run `git pull`, `pnpm install`, `pnpm build` and `pnpm pack:local` in `lectern`, then `npm install` in your project.

## Why Lectern

- **Slides as data.** JSON with a published schema, or quick Markdown. Errors point at the exact slide and block, with "did you mean" suggestions.
- **Secure by construction.** Content is never rendered as HTML. Built decks need no inline scripts or styles, run under a strict CSP and make no third-party requests. Passphrase-protected decks use real encryption (AES-256-GCM, PBKDF2-SHA-256 with 600k iterations), not a JavaScript gate.
- **Themes that can't break layout.** Themes set `--gs-*` tokens inside a cascade layer, and the engine owns the canvas. Contrast is checked by `lectern validate`.
- **Presenter view.** Current and next slide, notes, clock, timer and pace. It stays in sync with the audience window, works from `file://` and asks for the passphrase only once.
- **Prints properly.** One slide per page at the right aspect ratio, with optional notes or a handout layout and page numbers.
- **Accessible.** Keyboard and touch navigation, slide changes announced to screen readers, focus management, reduced-motion support, and axe-checked in CI.
- **Small.** The whole runtime is about 15 KiB gzipped, held to a size budget in CI.

## Packages

| Package                                     | What                                                             |
| ------------------------------------------- | ---------------------------------------------------------------- |
| [`create-lectern`](packages/create-lectern) | Project scaffolder with seven starter templates                  |
| [`@gracesoft/lectern-cli`](packages/cli)    | `lectern dev / build / new / validate / convert`                 |
| [`@gracesoft/lectern`](packages/core)       | Deck model, parser, JSON Schema, browser runtime, themes, crypto |

## Examples

| Example                                      | What it shows                                                                                                                             |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| [`examples/acme-intro`](examples/acme-intro) | A 14-slide introduction to a fictitious company, with a custom theme and a call to action. Its README lists which slide uses each feature |
| [`examples/multi-deck`](examples/multi-deck) | Three decks sharing one config: JSON with a custom theme, Markdown, and a passphrase-protected deck                                       |

To run one from your clone (use pnpm; `npm install` skips the workspace packages):

```sh
pnpm install
pnpm build
cd examples/acme-intro
node ../../packages/cli/bin/lectern.js dev
```

## Presenting

| Key                          | Action                                   |
| ---------------------------- | ---------------------------------------- |
| `→` `←`                      | Next / previous top-level slide          |
| `↓` `↑`                      | Next / previous vertical (child) slide   |
| `Space`, `N`, `PageDown`     | Next step (fragments first, then slides) |
| `P`, `PageUp`, `Shift+Space` | Previous step                            |
| `Home` / `End`               | First / last slide                       |
| `O`, `Esc`                   | Slide overview                           |
| `F`                          | Fullscreen                               |
| `S`                          | Presenter view (opens a synced window)   |

Touch: swipe left and right for slides, up and down for vertical slides. Deep links: `#/3/2` or `#/<slide-id>`.

## Documentation

- [Deck format](docs/deck-format.md): JSON and Markdown reference
- [CLI](docs/cli.md): project layout, config, commands
- [Theming](docs/theming.md): tokens, layers, custom themes, Tailwind
- [Features and print](docs/features-and-print.md): progress, counter, timing, print options
- [Security](docs/security.md): CSP, encryption, audience builds
- [Versioning and migration](docs/versioning.md)

The documentation is also available as a deck built with Lectern itself (`pnpm docs:build`, output in `docs/site/dist`).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Security issues: [SECURITY.md](SECURITY.md).

MIT © GraceSoft
