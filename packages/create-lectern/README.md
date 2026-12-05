# create-lectern

Scaffold a [GraceSoft Lectern](../../README.md) project.

```sh
npm create lectern@latest my-talks
pnpm create lectern my-talks
bun create lectern my-talks
```

The prompts ask for: project name → starter template → theme → JSON or Markdown → feature toggles → install dependencies? → initialise git?

Every answer can be given as a flag, which is useful in CI. The output is identical either way:

```sh
npm create lectern@latest my-talks -- --template workshop --theme dark --format md \
  --features counter,progress,timing --no-install --git --yes
```

| Flag                         |                                                                                                                                                                     |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `[dir]`, `--name <dir>`      | project directory                                                                                                                                                   |
| `--template <name>`          | `blank`, `conference-talk`, `lightning-talk`, `pitch-deck`, `workshop`, `product-demo`, `sermon`                                                                    |
| `--theme <name\|path>`       | `light`, `dark`, `gracesoft`, or a theme file path                                                                                                                  |
| `--format json\|md`          | deck format (default `json`)                                                                                                                                        |
| `--features a,b`             | toggles to switch on (`progress`, `verticalIndicator`, `counter`, `timing`, `sectionLabel`, or `none`). If you leave this out, the template's own settings are kept |
| `--install` / `--no-install` | install with the package manager that launched the scaffolder (npm, pnpm, yarn or bun)                                                                              |
| `--git` / `--no-git`         | `git init` plus a first commit. A remote is never created. If git is missing, a notice is shown                                                                     |
| `-y`, `--yes`                | never prompt. Defaults are blank, light, JSON, no install, git on                                                                                                   |
| `--force`                    | write into a non-empty directory (interactive runs ask instead)                                                                                                     |

Generated project:

```
my-talks/
  package.json          dev / build / validate scripts
  lectern.config.ts     project title and theme
  decks/main/deck.json  your deck ($schema reference for editor completion)
  themes/tokens.css     only for templates that ship optional tokens
  assets/
  .gitignore            node_modules/, dist/, .lectern/, .env
  README.md
```

Templates are data only: a deck file and, optionally, theme tokens. They contain no scripts and no HTML.
