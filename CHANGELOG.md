# Changelog

All three packages (`@gracesoft/lectern`, `@gracesoft/lectern-cli`, `create-lectern`) share one version. Changesets writes the per-package changelogs at release time. This file is the human-readable summary. Upgrade notes are in [docs/versioning.md](docs/versioning.md).

## 1.0.0 (unreleased)

The first stable release. The deck schema v1, the `--gs-*` theme token contract, the CLI commands and flags, and the runtime API are now covered by semver.

### Deck model

- JSON deck format with a published JSON Schema, plus a flat Markdown format that converts one-way to JSON (`lectern convert`). Both produce the same model.
- Block types: heading, text, list, code, image, quote and columns. Layouts: default, title, section, center and split. Vertical (child) slides, fragments, per-slide transitions and durations.
- Validation with located errors (`slide 3.2, block 1: …`) and "did you mean" suggestions. Unknown keys are warnings.

### Runtime

- DOM renderer that never uses `innerHTML`. Inline Markdown has raw HTML disabled and safe URLs only.
- Keyboard, touch, hash deep links and an overview grid. `prefers-reduced-motion` is respected.
- View Transitions for slide changes and Motion for fragments.
- Progress bar, vertical indicator, counter, timing estimate and section label, toggled at project, deck or slide level.
- Presenter view (`S`): current and next slide, notes, clock, timer and pace. Synced over `postMessage`/`BroadcastChannel` and works from `file://`.
- Print stylesheet: one slide per page sized to the aspect ratio, with notes below or as a handout, optional backgrounds and page numbers.
- Accessible: slide announcements through a polite live region, a labelled overview dialog with focus management, and no focus traps. Built-in themes meet WCAG AA contrast, chrome included.

### Theming

- Cascade layers `gs-engine, gs-theme, gs-print, gs-print-user, gs-user`. Themes cannot move or resize the canvas.
- Built-in `light`, `dark` and `gracesoft` themes. Tailwind v4 bridge (`tailwind.css`).
- Theme lint and contrast checks in `lectern validate`.

### CLI and scaffolder

- `lectern dev` (production CSP, live reload), `build`, `new deck`, `validate` and `convert`. Multi-deck projects with shared and deck-local themes and assets, and an index page.
- `npm create lectern@latest` with seven data-only starter templates, prompts or flags, package-manager detection, and an optional git init that never creates a remote.

### Security

- Built pages have no inline scripts or styles and make no third-party requests, and they work under `default-src 'self'`.
- Passphrase-protected builds use AES-256-GCM with PBKDF2-SHA-256 (600,000 iterations) via WebCrypto. Slides, notes, titles and images are all encrypted. The presenter window reuses the unlocked deck.
- Audience builds strip speaker notes (`--strip-notes`).
- `lectern validate` refuses secrets in config and deck files.

### Quality gates

- Unit, integration and end-to-end suites (Vitest, Playwright on Chromium, Firefox and WebKit), axe accessibility checks, a CSP-violation watcher, a 100-slide performance fixture, template × theme visual baselines, a bundle size budget and a published-file allowlist.

## 0.1.0

Internal pre-release while milestones M0 to M10 were built.
