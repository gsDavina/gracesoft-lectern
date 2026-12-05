# @gracesoft/lectern-cli

The `lectern` command: develop, build, validate and convert [Lectern](../../README.md) decks.

```sh
npm create lectern@latest my-talks   # new project (recommended)
npm i -D @gracesoft/lectern-cli       # or add to an existing one
```

| Command                   |                                                                                           |
| ------------------------- | ----------------------------------------------------------------------------------------- |
| `lectern dev`             | Live preview with the production CSP, reloads on change                                   |
| `lectern build`           | Static output in `dist/<deck>/`. Supports `--strip-notes`, `--encrypt`, `--deck`, `--out` |
| `lectern new deck <name>` | New deck from a starter template (`--template`, `--format json\|md`, `--theme`)           |
| `lectern validate`        | Schema, paths, theme lint, contrast and secrets. Exits 1 on errors                        |
| `lectern convert deck.md` | One-way Markdown → JSON                                                                   |

Built decks are plain static files. They open from disk or any static host, contain no inline scripts or styles, and make no third-party requests.

Full reference: [docs/cli.md](../../docs/cli.md). Encryption and audience builds are covered in [docs/security.md](../../docs/security.md).

MIT licensed.
