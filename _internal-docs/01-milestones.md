# GraceSoft Lectern — Milestones

> A developer-first slide engine in the spirit of Reveal.js: decks written as **JSON** (primary, 2-depth) or **Markdown** (flat, quick), themed with a **heavily tokenised Tailwind 4** contract, built and scaffolded by a CLI.

**Status:** In progress (see `03-progress.md`) · **Owner:** D.L. · **Last updated:** 25 Nov 2026

---

## Guiding principles

1. **One deck model.** JSON and Markdown both compile to the same normalised internal model; the renderer knows only that model.
2. **No HTML, no plain text input.** Text fields accept inline Markdown parsed with raw HTML disabled. Security is a feature: CSP-friendly by default.
3. **The engine owns structure; themes own tokens.** Layout, scaling and transition mechanics live in `@layer gs-engine` and cannot be overridden by supported theme APIs.
4. **Presets over raw config.** Transitions, counters and print options are enums, not free-form settings.
5. **Honest security.** Passphrase protection means real encryption, never a JavaScript check.
6. **One code path.** A single-deck project is a multi-deck project with one deck.

---

## Package layout

| Package                      | Purpose                                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------------------ |
| `@gracesoft/lectern`         | Core runtime: parse, validate, render, navigate, plugins (vanilla TypeScript, Vite library mode) |
| `@gracesoft/lectern-cli`     | `lectern dev`, `build`, `new`, `validate`, `convert`                                             |
| `create-lectern`             | Interactive scaffolder (`npm create lectern@latest`)                                             |
| `@gracesoft/lectern-theme-*` | Additional themes (post-1.0)                                                                     |

---

## Open decisions (resolve before the milestone that depends on them)

| #   | Decision                                                                           | Leaning                                 | Blocks  |
| --- | ---------------------------------------------------------------------------------- | --------------------------------------- | ------- |
| D1  | Does Markdown support vertical slides?                                             | Flat only; nesting means JSON           | M1      |
| D2  | Primary mode: static output (CLI → HTML) vs runtime library (`new Deck(el, json)`) | Static-first, runtime API exposed       | M2, M10 |
| D3  | Allow Tailwind utility classes inside deck JSON?                                   | No for v1 — tokens and slots only       | M3      |
| D4  | Licence and business model (open source vs paid tiers)                             | TBD                                     | M0, M11 |
| D5  | Key derivation for encryption: PBKDF2 (WebCrypto, zero deps) vs Argon2 (WASM)      | PBKDF2 with high iteration count for v1 | M10     |

---

## M0 — Foundations

**Goal:** A repo you can build on with confidence.

- [ ] Claim npm org `@gracesoft` and package names `@gracesoft/lectern`, `@gracesoft/lectern-cli`, `create-lectern`
- [ ] Create `GraceSoft-Dev/lectern` repo; check domain availability
- [x] Monorepo with pnpm workspaces (`packages/core`, `packages/cli`, `packages/create-lectern`, `themes/`, `templates/`, `examples/`)
- [x] TypeScript strict mode, ESLint, Prettier
- [x] Vitest (unit) and Playwright (end-to-end, visual) wired up
- [x] CI: lint, typecheck, test, build on every PR
- [x] Changesets (or equivalent) for versioning
- [x] Decide licence (D4); add `LICENSE`, `SECURITY.md`, `CONTRIBUTING.md`

**Exit criteria:** CI green on an empty package that builds and publishes a dry-run tarball.

---

## M1 — Deck model and schema v1

**Goal:** Every deck, from either format, becomes one validated model.

- [x] Define schema v1 with Zod; export JSON Schema for editor autocomplete (`$schema`)
- [x] Top-level shape: `version`, `meta`, `features`, `slides[]`
- [x] `meta`: `title`, `author`, `theme` (style path), `aspect`, `lang`
- [x] Slides: `id?`, `title?`, `layout?`, `blocks[]`, `notes?`, `transition?`, `duration?`, `children[]` (max depth 2)
- [x] Block types v1: `heading`, `text`, `list`, `code`, `image`, `quote`, `columns`
- [x] Inline Markdown parser with raw HTML disabled
- [x] Markdown deck parser: YAML frontmatter → `meta`/`features`; `---` separates slides; `Note:` marker for speaker notes
- [x] Normalise both formats into the same internal model
- [x] Navigation order resolver (1 → 1.1 → 1.2 → 2) as a single shared utility
- [x] Human-friendly validation errors with slide paths (e.g. `slide 3.2: unknown block type "colums"`)
- [x] Style path rules: relative or same-origin only

**Exit criteria:** Fixture decks in both formats produce identical models; invalid decks fail with precise, located errors.

---

## M2 — Renderer and navigation

**Goal:** A deck displays and navigates correctly in the browser.

- [x] Fixed logical canvas (e.g. 1920×1080 for 16:9) scaled to the viewport
- [x] Block renderers emitting stable slot hooks (`data-gs-block`, `data-gs-slide-layout`)
- [x] Keyboard navigation (arrows, space, Page Up/Down, Home/End)
- [x] Touch/swipe navigation
- [x] URL hash sync and deep links (`#/3/2`)
- [x] Fragments (step-by-step reveals within a slide)
- [x] Overview grid (Esc)
- [x] Public runtime API: `new Deck(el, model)`, `next()`, `prev()`, `goTo(h, v)`, events
- [x] Plugin hook interface (internal first; public later)

**Exit criteria:** Example decks navigate fully by keyboard, touch and URL; overview mode works.

---

## M3 — Theming contract (Tailwind 4)

**Goal:** Users can restyle freely without breaking the engine.

- [x] Cascade layers: `gs-engine` → `gs-theme` → `gs-print` → `gs-user` (unsupported escape hatch)
- [x] Publish the token list via `@theme` (`--gs-color-*`, `--gs-font-heading`, `--gs-font-body`, `--gs-slide-padding`, `--gs-radius-*`, `--gs-progress-height`, etc.)
- [x] Document slot hooks for the medium tier
- [x] Ship 3 built-in themes (e.g. light, dark, one GraceSoft-branded)
- [x] Theme loading via `meta.theme`, honouring the style path rules
- [x] Theme linting: warn on remote `url()` references

**Exit criteria:** Every template renders correctly with every built-in theme; no theme can move or resize the canvas.

---

## M4 — Transitions and motion

**Goal:** Polished, accessible movement with zero config.

- [x] Slide transitions via the View Transitions API
- [x] Fragment animations via Motion (motion.dev)
- [x] Preset enum: `fade`, `slide`, `zoom`, `none` (deck-level default, per-slide override)
- [x] Respect `prefers-reduced-motion` (fall back to `none` or a short fade)
- [x] Graceful fallback where View Transitions are unsupported

**Exit criteria:** All presets work forwards and backwards across both depths; reduced motion is honoured.

---

## M5 — Toggleable features

**Goal:** Everything in `features` works and can be switched off.

- [x] Progress bar for top-level slides, with `hideOnFirst`
- [x] Vertical indicator when the current slide has children
- [x] Slide counter with formats `h/total`, `h.v`, `h.v/total`
- [x] Presenting time: estimate from word count plus base seconds per slide; per-slide `duration` override
- [x] Section label (breadcrumb) derived from the parent slide's `title`
- [x] Each feature independently toggleable at project, deck and slide level

**Exit criteria:** Every toggle combination renders without layout shift.

---

## M6 — Presenter view and speaker notes

**Goal:** A presenter view comparable to Reveal.js, with no server.

- [x] Presenter window opened via `window.open`
- [x] Sync between windows via `BroadcastChannel`
- [x] Shows current slide, next slide (from the shared navigation order), notes, clock and elapsed time against the estimate
- [x] Controls in either window stay in sync
- [x] Works on static hosting and `file://`

**Exit criteria:** Navigating from either window keeps both in sync across a full deck run-through.

---

## M7 — Print stylesheet

**Goal:** Reliable print/PDF output with minimal user freedom.

- [x] Print stylesheet generated from theme tokens
- [x] One slide per page; `@page` sized to the deck aspect ratio
- [x] All fragments visible; transitions disabled
- [x] Vertical slides flattened in navigation order
- [x] Exposed options only: `--gs-print-margin`, backgrounds on/off, page numbers on/off, notes (`none` | `below` | `handout`)
- [x] User overrides confined to `@layer gs-print-user` (unsupported)

**Exit criteria:** Browser print-to-PDF of every example deck matches the expected page count and order.

---

## M8 — CLI and multi-deck projects

**Goal:** One repo, many decks, one command set.

- [x] Project structure: `lectern.config.ts`, `themes/`, `assets/`, `decks/<slug>/`
- [x] Config cascade: project config → deck `meta` → per-slide settings
- [x] `lectern dev` (hot reload; own static server + SSE instead of Vite — see 03-progress.md)
- [x] `lectern build` (all decks) and `lectern build --deck <slug>`
- [x] Output to `dist/<slug>/`, plus an optional generated deck index page
- [x] `lectern new deck <name> [--template <name>]`
- [x] `lectern validate` (schema, style path rules, remote URL warnings, secrets in config)
- [x] `lectern convert <deck.md>` (one-way Markdown → JSON upgrade)

**Exit criteria:** A three-deck example project builds, validates and serves with shared and overridden themes.

---

## M9 — Scaffolder (`create-lectern`)

**Goal:** Astro/Vite-style onboarding.

- [ ] Interactive flow: project name → starter template → theme → JSON or Markdown → toggles → install dependencies? → initialise git?
- [ ] Non-interactive flags for CI and scripting
- [ ] Detect the package manager that launched it (npm, pnpm, bun)
- [ ] Generated files include the `$schema` reference
- [ ] `.gitignore` includes `node_modules/`, `dist/`, `.env`
- [ ] Optional initial commit; never creates a remote
- [ ] Starter templates: conference talk, lightning talk, pitch deck, workshop/lesson, product demo, sermon
- [ ] Templates are data only (deck file plus optional tokens); no scripts or HTML

**Exit criteria:** Every template × theme combination scaffolds, builds and passes `validate` with zero edits.

---

## M10 — Passphrase protection and audience builds

**Goal:** Real confidentiality for decks on static hosting.

- [x] Build-time encryption of the deck payload with AES-GCM
- [x] Key derived from the passphrase (D5)
- [x] In-browser unlock screen; decrypt with WebCrypto
- [x] Passphrase supplied via prompt or environment variable only — never in deck files or config
- [x] Presenter window reuses the unlocked deck via `window.opener` (no second prompt)
- [x] `--strip-notes` / audience build removes speaker notes from the output
- [x] Per-deck settings in multi-deck projects

**Exit criteria:** Encrypted output reveals no slide content, notes or titles without the passphrase.

---

## M11 — Hardening, accessibility, docs and 1.0

**Goal:** Ship something you would stake GraceSoft's security reputation on.

- [ ] Accessibility pass: `aria-live` slide announcements, focus management, keyboard-only use, contrast checks on built-in themes
- [ ] Verified to run under a strict CSP (no inline scripts or styles required)
- [ ] Performance budget for the core bundle (set a target size)
- [ ] Documentation site — built with Lectern itself where sensible
- [ ] Migration notes and schema versioning policy
- [ ] Publish 1.0 to npm; announce

**Exit criteria:** The full test checklist passes; 1.0 is published.

---

## Post-1.0 backlog

- `lectern pdf` via headless Playwright (opt-in plugin)
- Framework adapters (React, Astro, Svelte)
- Public plugin API
- Community templates and themes registry
- Further block types (tables, embeds without HTML, diagrams)
