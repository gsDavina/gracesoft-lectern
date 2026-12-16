---
version: 1
title: Getting started with Lectern
transition: slide
---

::: layout=title

# Lectern

Slides as data, for developers.

Note: This deck is the getting-started guide. Press S for the presenter view.

---

## Create a project

```sh
node lectern/packages/create-lectern/bin/create-lectern.js my-talks
cd my-talks
npm install
npm run dev
```

Lectern isn't on npm: first clone it and run `pnpm install`, `pnpm build` and `pnpm pack:local` in `lectern`. Pick a template, a theme and JSON or Markdown. Everything the prompts ask can also be given as a flag.

---

## What you get

- `decks/main/deck.json`: your deck, with a `$schema` for editor completion
- `lectern.config.ts`: project title, theme and defaults
- `themes/` and `assets/`: shared by every deck
- `npm run build`: static files in `dist/`, which open from disk or any static host

---

## Presenting

- **→ ←** slides, **↓ ↑** vertical slides
- **Space** next step, **O** overview, **F** fullscreen
- **S** presenter view: notes, next slide, timer and pace
- Print to PDF from the browser: one slide per page

---

## Commands

```sh
lectern dev                      # live preview
lectern build --strip-notes      # audience build
lectern new deck keynote --format md
lectern validate                 # schema, paths, contrast, secrets
lectern convert decks/x/deck.md  # Markdown to JSON
```

---

::: layout=center

## Next

Read the deck format reference, then make it yours with a theme.
