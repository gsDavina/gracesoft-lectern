# GraceSoft Lectern — Implementation Progress

Running log of implementation work against `01-milestones.md` and `02-test-checklist.md`. Newest entries at the bottom of each milestone section; the summary table is kept current.

## Summary

| Milestone | State | Notes |
|---|---|---|
| M0 Foundations | ✅ Done (owner items open) | npm org / GitHub org / domain need the owner |
| M1 Deck model | ✅ Done | traversal check lands with the CLI (M8) |
| M2 Renderer | ✅ Done | |
| M3 Theming | ✅ Done | template × theme visuals after M9 |
| M4 Transitions | ✅ Done | |
| M5 Features | ✅ Done | |
| M6 Presenter | ✅ Done | |
| M7 Print | ✅ Done | |
| M8 CLI | ⏳ | |
| M9 Scaffolder | ⏳ | |
| M10 Encryption | ⏳ | |
| M11 Hardening / 1.0 | ⏳ | |

## Items that need the owner (cannot be done from the codebase)

- Claim npm org `@gracesoft` and the three package names.
- Create `GraceSoft-Dev/lectern` (work currently lives in `gsDavina/gracesoft-lectern`); check domain availability.
- D4 business model (licence is MIT per the existing `LICENSE`; paid tiers undecided).
- Publishing 1.0 to npm with provenance, and the announcement.
- Manual checks: screen readers (VoiceOver/NVDA), real-device touch, cross-browser print spot checks, fresh-machine smoke test.

---

## M0 — Foundations

**Done**

- pnpm workspace: `packages/core` (`@gracesoft/lectern`), `packages/cli` (`@gracesoft/lectern-cli`), `packages/create-lectern`, plus top-level `themes/`, `templates/`, `examples/`, `e2e/`.
- `tsconfig.base.json` with `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`.
- ESLint 9 flat config (typescript-eslint), Prettier, `format:check` in CI.
- Vitest (`pnpm test`) and Playwright (`pnpm test:e2e`, Chromium locally; Firefox/WebKit/mobile with `LECTERN_ALL_BROWSERS=1`, which CI sets).
- GitHub Actions: lint, format, build, typecheck, test, `npm pack --dry-run` on Ubuntu/Windows/macOS; separate e2e job.
- Changesets with the three packages versioned together (`fixed`).
- `SECURITY.md`, `CONTRIBUTING.md`; licence stays MIT (existing `LICENSE`).
- Core builds with Vite library mode (ESM entries `index`, `model`, `crypto`) plus a classic IIFE `lectern.iife.js` so built decks work from `file://` and under a strict CSP.

**Exit check:** build, typecheck, test, e2e smoke and `pnpm pack:dry` all green locally.

**Open (owner):** npm org and names, GitHub org repo, domain.

---

## M1 — Deck model and schema v1

**Done**

- `packages/core/src/model/types.ts`: normalised model (`Deck`, `Meta`, `Features`, `Slide`, 7 block types, enums for aspect, transition, counter format, layout, print notes).
- `parse/schema.ts`: Zod 4 schema (`deckSchema`) and `deckJsonSchema()` (draft 2020-12 via `z.toJSONSchema`), written to `dist/schema.json` at build for `$schema` autocomplete.
- `model/inline.ts`: inline Markdown parser (strong, em, del, code, links with titles, escapes, line breaks). Produces a token tree and is rendered with DOM APIs only. Raw HTML is always literal text. `safeUrl` allows http(s), mailto and relative URLs only (control characters stripped before the scheme check).
- `parse/markdown.ts`: Markdown deck parser. YAML frontmatter maps to `meta`/`features`, `---` splits slides (not inside fences), `Note:` starts speaker notes, the first `#`/`##` heading becomes the slide title, and an optional `::: layout=… transition=… duration=… id=…` attribute line sets slide settings. Accepts both `"…"` and `'…'` link/image titles, so Prettier-formatted decks still parse.
- `parse/validate.ts`: one pipeline for both formats (Markdown is converted to the same raw input and then validated). Errors carry located paths such as `slide 3.2, block 1: unknown block type "colums" (did you mean "columns"?)`. Unknown keys produce warnings with suggestions. JSON syntax errors give line and column. Missing or unsupported `version` gets a dedicated message with an upgrade hint.
- `model/nav.ts`: `navOrder()` (1 → 1.1 → 1.2 → 2), the single shared resolver.
- `model/stylepath.ts`: theme is a built-in name (`light`, `dark`, `gracesoft`) or a relative or same-origin `.css` path. URLs, protocol-relative paths and other schemes are rejected.
- `model/timing.ts`: word count (CJK-aware) and the presenting-time estimate (used in M5/M6).
- Config cascade hook: `validateDeck(input, { meta, features })` puts project defaults underneath deck values.

**Decisions**

- D1 resolved: Markdown is flat; nesting needs JSON.
- `version` is required in both formats (the scaffolder writes it).
- Slide `title` is metadata (section label, overview, presenter, a11y). Only heading blocks render.
- Deck title falls back to the first slide title or heading, then "Untitled deck".
- Image `src` rejects `data:` as well as `javascript:` (keeps a strict `img-src 'self'` CSP viable).

**Tests:** `packages/core/test/{model,inline,stylepath}.test.ts`, 44 tests.

**Deferred to later milestones:** path traversal check (build time, M8); the shared-resolver test across presenter, print and counter (after M6/M7).

---

## M2 — Renderer and navigation · M4 — Transitions and motion

**Done**

- `runtime/render.ts`: DOM-only block renderers (`createElement` + `textContent`) with stable hooks: `data-gs-block`, `data-gs-slide-layout`, `data-gs-fragment`, `data-gs-columns`/`data-gs-column`, `data-gs-fit`, `data-gs-lang`. Each nav entry is rendered as a `.gs-page`, which holds the slide, its notes (for print and presenter) and a page number (for print).
- `runtime/deck.ts`: `new Deck(el, model, options)`.
  - Fixed logical canvas (1920×1080 for 16:9; also 4:3, 16:10, 1:1), scaled with CSSOM custom properties (`--gs-scale`) and a ResizeObserver. Letterboxed and centred.
  - Keyboard: arrows (Right/Left = top level, Down/Up = children, each stepping fragments first), Space/Shift+Space, PageDown/PageUp, `n`/`p`, Home/End, Esc/`o` overview, `f` fullscreen. Keys are ignored in inputs or with modifier keys.
  - Touch swipe (40px threshold, horizontal = top level, vertical = children).
  - Hash sync `#/3/2` (1-based; `v` 0 is the parent) and `#/<slide-id>`. History entries are created, so back/forward work. An invalid hash falls back to slide 1 via `replaceState`.
  - Fragments: block-level `fragment: true` and per-item `list.fragments`. Going back onto a slide shows all its fragments.
  - Overview grid (Esc): thumbnails are cloned slides, each a button. Arrow keys, Enter and Esc work, focus is trapped inside, and focus returns to the deck on close.
  - API: `next/prev/right/left/up/down/first/last/goTo(h, v, f)/toggleOverview/destroy`; getters `position`, `index`, `total`, `current`; events via `on()` and DOM `gs:*` CustomEvents (`ready`, `slidechanged`, `fragmentshown`, `fragmenthidden`, `overviewshown`, `overviewhidden`, `themeerror`).
  - Plugin hook: `deck.use(plugin)` (a plugin may return a teardown), `options.onKey`, and the `onStateChange` hook (used by the presenter, M6). Internal for now.
  - `aria-live` announcements and `inert`/`aria-hidden` on hidden pages (part of M11 a11y).
- `runtime/motion.ts`:
  - `Transitioner` wraps `document.startViewTransition`, sets `data-gs-vt` (preset) and `data-gs-dir` (left/right/up/down) on `<html>`, and skips any in-flight transition before starting the next. The update callback always renders the *latest* state, so rapid input cannot desync.
  - `FragmentAnimator` uses Motion (`motion/mini`, WAAPI-based) and `complete()`s a running animation before the next one starts.
  - Reduced motion → `none`. No View Transitions support → instant swap.
- `styles/engine.css`: cascade layers `gs-engine, gs-theme, gs-print, gs-print-user, gs-user`. Structural rules are `!important` inside `gs-engine` and scoped to `@media screen`, so print can restructure while themes can't. View-transition keyframes for each preset and direction.
- `boot.ts` → `lectern.iife.js` (11.6 KB gzip): classic script that reads `<script type="application/json" id="gs-deck">`, so it needs no inline JS and works on `file://`.

**Tests:** `e2e/renderer.spec.ts`, `e2e/transitions.spec.ts` (23 Playwright tests). They are served by `e2e/serve.mjs` with a strict CSP header (`default-src 'self'`, no `unsafe-inline`); the run-through test also asserts zero console errors and zero third-party requests. Swipe uses synthetic TouchEvents in Chromium. Mobile Chrome and Safari projects run `@touch` tests when `LECTERN_ALL_BROWSERS=1` (CI).

**Decisions**

- Hash positions are 1-based to match `#/3/2` = slide 3.2 and the `h.v` counter.
- Right/Down step through remaining fragments before moving (Reveal.js behaviour).
- Reduced motion turns slide transitions off entirely, not a short fade.

---

## M3 — Theming · M5 — Toggleable features · M7 — Print stylesheet

**Done**

- **Layers:** `gs-engine → gs-theme → gs-print → gs-print-user → gs-user`, declared in every Lectern stylesheet. Engine structure is `!important` and screen-only; print structure is `!important` in `gs-print`. Since important declarations reverse layer order, neither themes nor unlayered CSS can move, resize or transform the canvas (e2e-tested with layered *and* unlayered attempts).
- **Tokens:** `--gs-color-*` (13), `--gs-font-*`, type scale, spacing, `--gs-radius-*`, `--gs-progress-height`, `--gs-transition-duration`, `--gs-print-margin`. Published to Tailwind 4 via `@gracesoft/lectern/tailwind.css` (`@theme inline`, e.g. `bg-gs-bg`, `rounded-gs-md`), compiled in a unit test with `tailwindcss` 4.
- **Built-in themes** (`themes/`): `light`, `dark`, `gracesoft` (brand #372aac, accent title/section slides via slot hooks). They are bundled into `lectern.css` and selected by `data-gs-theme`. Custom themes load via `<link>` (same-origin), with a visible error banner and light fallback if the file is missing.
- **Theme lint** (`model/themelint.ts`): warns on remote `url()`/`@import`, unlayered themes, and engine selectors. `checkContrast()` gives WCAG AA checks for 7 text/background token pairs. All built-in themes pass.
- **Docs:** `docs/theming.md` (layers, tokens, slot hooks, Tailwind) and `docs/features-and-print.md`.
- **Features:** progress (top-level only, `hideOnFirst`), vertical indicator, counter (`h/total`, `h.v`, `h.v/total`), timing (remaining estimate, per-slide `duration` override), and section label (parent title). The cascade is project → deck → slide (slide on/off wins both ways). Chrome is outside the canvas, so there is no layout shift (rects plus pixel comparison).
- **Print:** named `@page`s per aspect (16:9 → 1920×1080 px, etc.), one page per nav entry in nav order, fragments forced visible, all animations and transitions off, `print-color-adjust` for backgrounds, page numbers, notes `none | below | handout` (A4 portrait).

**Tests:** `packages/core/test/{theme,features}.test.ts`; `e2e/{theming,features,print}.spec.ts`. Print checks use Chromium `page.pdf()`, counting `/Type /Page` and reading `/MediaBox`. Totals: 71 unit + 48 e2e, all green.

**Deferred:** visual-regression snapshots of every *template* × theme (templates arrive in M9). Cross-browser print is a manual spot check.

---

## M6 — Presenter view and speaker notes

**Done**

- `runtime/presenter.ts`:
  - `audienceSync()` deck plugin: the `S` key or a hover/focus-visible **Presenter** button opens `?presenter` via `window.open`. A blocked popup shows an `role="alert"` notice explaining how to allow pop-ups.
  - `SyncChannel`: `postMessage` through the popup / `window.opener` references (works on `file://`, where the target origin is `*` and incoming messages must report the page's own origin) plus `BroadcastChannel` on http(s), so either window can reload and resync. Messages carry a deck key (path + title) and ids for de-duplication. Remote state is applied without echo.
  - `mountPresenter()`: current slide (full `Deck`, keyboard and touch enabled, so it is a full controller), next-slide preview (a second `Deck` positioned at `order[index + 1]` from the shared resolver, with "End of deck" at the end), notes (inline Markdown, DOM-rendered, HTML escaped), wall clock, elapsed timer with Pause/Resume and Reset, total estimate, and pace (ahead / behind / on time) against the cumulative estimate up to the current slide.
  - The model is only ever handed (on request) to the window this page opened, never over BroadcastChannel. Groundwork for encrypted decks (M10).
- `boot.ts` detects `?presenter` and mounts the presenter view; otherwise it mounts the deck plus `audienceSync`.

**Tests:** `e2e/presenter.spec.ts` (8). Covers key and button open, both-way sync including fragments, next preview through children, escaped notes, clock/timer/pause/reset/pace (Playwright fake clock), close/reopen resync, blocked popup, and `file://`. `packages/core/test/shared-resolver.test.ts` proves the renderer, print order, counter and presenter preview share `navOrder()`.
