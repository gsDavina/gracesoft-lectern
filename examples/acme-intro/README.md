# Acme introduction

A company introduction for Acme Pte. Ltd., a fictitious company, built to show what a Lectern deck can do. Founded by Jane Doe on 26 January 2026; the product, milestones and contact address are made up.

From the repo root, install and build the packages once:

```sh
pnpm install
pnpm build
```

Then, from this folder:

```sh
node ../../packages/cli/bin/lectern.js dev
node ../../packages/cli/bin/lectern.js validate
node ../../packages/cli/bin/lectern.js build
```

`build` writes `dist/introduction/index.html`, which opens straight from disk.

## Where each feature is used

| Feature | Slide |
| --- | --- |
| Layouts | `title` 1 and 9, `default` 2, `split` 4, `section` 5, `center` 8 |
| Transitions | `slide` (deck default), `fade` 4, 5.2 and 8, `zoom` 5 and 9, `none` 5.4 |
| Vertical slides, section label, dots | 3 and 5 |
| Fragments | list items 3.1, 5.1 and 7; whole blocks 4 and 5.1; inside columns 5.3 |
| Columns | two 5.3 and 5.4, three 6, four 2 |
| Images | decorative 1, `cover` with caption 3, `contain` with caption 5.2 |
| Code, quotes, ordered list | 5.4; 4 and 8; 5.1 |
| Inline Markdown | bold, italic, code, strikethrough, links |
| Deep links | `#/product`, `#/first-year`, `#/start`, linked from slide 2 |
| Timing and `duration` | estimate in the corner; set by hand on 1, 4, 5.4, 8 and 9 |
| Per-slide feature switches | 1 and 8 |
| Custom theme | `themes/acme.css` |
| Config cascade | the deck overrides the theme and counter format in `lectern.config.ts` |
| Speaker notes and print | notes on every slide, printed below each page |

Two features belong to the build, not the deck:

```sh
node ../../packages/cli/bin/lectern.js build --strip-notes --out dist-audience
LECTERN_PASSPHRASE='choose your own' node ../../packages/cli/bin/lectern.js build --encrypt --out dist-protected
```
