# GraceSoft Lectern — Implementation Progress

Running log of implementation work against `01-milestones.md` and `02-test-checklist.md`. Newest entries at the bottom of each milestone section; the summary table is kept current.

## Summary

| Milestone | State | Notes |
|---|---|---|
| M0 Foundations | ✅ Done (owner items open) | npm org / GitHub org / domain need the owner |
| M1 Deck model | ✅ Done | traversal check lands with the CLI (M8) |
| M2 Renderer | ✅ Done | |
| M3 Theming | ✅ Done | template × theme visual baselines added in M9 |
| M4 Transitions | ✅ Done | |
| M5 Features | ✅ Done | |
| M6 Presenter | ✅ Done | |
| M7 Print | ✅ Done | |
| M8 CLI | ✅ Done | cross-OS CI run pending |
| M9 Scaffolder | ✅ Done | |
| M10 Encryption | ✅ Done | |
| M11 Hardening / 1.0 | ✅ Done (release is an owner item) | publish + manual checks need the owner |

## Items that need the owner (cannot be done from the codebase)

- Claim npm org `@gracesoft` and the three package names.
- Create `GraceSoft-Dev/lectern` (work currently lives in `gsDavina/gracesoft-lectern`); check domain availability.
- D4 business model (licence is MIT per the existing `LICENSE`; paid tiers undecided).
- Publishing 1.0 to npm with provenance, and the announcement (staged: `.github/workflows/release.yml` + `.changeset/lectern-1-0.md`; needs the `NPM_TOKEN` secret, and `repository.url` updated if the repo moves).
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

---

## M8 — CLI and multi-deck projects · M10 — Passphrase protection and audience builds

**Done**

- `packages/cli` (`lectern` bin):
  - `config.ts`: `lectern.config.{ts,mts,js,mjs,json}`, with TS loaded via `jiti`. `defineConfig`, `meta`/`features` project defaults, per-deck `decks.<slug>.{encrypt, stripNotes, passphraseEnv}`, `csp`, `index`, `outDir`, `decksDir`.
  - `project.ts`: deck discovery (`decks/<slug>/deck.json|deck.md`). `resolveDeckPath()` checks deck-local first, then project-shared, and rejects traversal (`../`) and paths outside the project. `checkDeck()` reports missing themes, missing images and remote images.
  - `build.ts`: per deck, copies shared `assets/` and `themes/`, then deck-local files on top (deck wins). Writes `index.html` (strict CSP meta, no inline JS/CSS, JSON data block with `<`/`>`/`&`/U+2028/2029 escaped), `lectern.js`, `lectern.css` and `page.css`. Optional `dist/index.html` + `index.css`. `--deck`, `--out`, `--strip-notes`, `--encrypt`, `--no-index`.
  - `validate`: schema, paths, theme lint, WCAG contrast of custom themes, remote URLs, and secrets in config/deck files (`passphrase`, `password`, `api_key`, …). Exit 1 on errors, 0 on warnings.
  - `new deck`: slugified name, from `templates/<name>/deck.json`, JSON (with `$schema` → `node_modules/@gracesoft/lectern/dist/schema.json`) or Markdown via the new `deckToMarkdown()` serializer in core. Refuses duplicates.
  - `convert`: Markdown → JSON (raw input plus `$schema`). Refuses to overwrite without `--force`.
  - `dev`: builds to `.lectern/dev`, serves with the production CSP *header*, watches decks/themes/assets/config (recursive `fs.watch`, debounced), and live-reloads via SSE (`/__lectern/events` plus an external `/__lectern/reload.js`, so still no inline script).
- `@gracesoft/lectern/crypto`: AES-256-GCM, PBKDF2-HMAC-SHA-256 with 600k iterations (min enforced on both encrypt and decrypt), fresh 16-byte salt and 12-byte IV per build, WebCrypto only (D5 resolved: PBKDF2).
- Encrypted builds: the payload is `{ deck, assets }`. Slide images are embedded in the ciphertext and become `blob:` URLs after unlock (CSP `img-src 'self' blob:`). The page title is "Protected deck", the index shows only the slug, and no asset files are shipped (only themes).
- Runtime unlock screen (`runtime/unlock.ts`): labelled form, async decrypt (never freezes), attempt counter, `aria-invalid`, focus management.
- Presenter: `?presenter` on an encrypted deck first asks the opener for the decrypted bundle (`postMessage` to the window that opened it only, never BroadcastChannel), so there is no second prompt. Opened directly, it shows the unlock screen.
- Passphrase sources: `passphraseEnv` → `LECTERN_PASSPHRASE_<SLUG>` → `LECTERN_PASSPHRASE` → hidden interactive prompt (asked twice, ≥ 8 chars). It is refused if it appears in config or deck files and is never logged.
- `examples/multi-deck`: three decks (JSON keynote with a shared custom theme override, Markdown lightning talk inheriting the project theme, encrypted deck with an image). Built by the real CLI in Playwright global setup.
- Core `.d.ts` now uses `.js` relative specifiers, so NodeNext consumers (including the CLI) resolve the types.
- Docs: `docs/cli.md`, `docs/security.md`.

**Tests:** `packages/cli/test/cli.test.ts` (18, including dev hot reload through the SSE stream), `packages/cli/test/encrypt.test.ts` (10, with grep over `dist/` for titles, text, notes and image names), `packages/core/test/crypto.test.ts` (6), `e2e/examples.spec.ts` (7: index links, theme override, unlock UX, wrong/repeated attempts, blob images, presenter without a second prompt, `file://` with CSP meta). Totals: 107 unit + 63 e2e.

**Decisions / deviations**

- `lectern dev` uses a small Node server + SSE rather than Vite. Built decks are static, CSP-strict pages that need no bundling, so Vite added weight without benefit. Dev serves the *exact* production output with the production CSP. Revisit if HMR of themes without full reload is wanted.
- D5 resolved: PBKDF2-SHA-256, 600k iterations.
- The secret scanner matches specific key names (`passphrase`, `password`, `client_secret`, `api_key`, …), not bare `secret`, so a deck slug `secret` isn't a false positive.

**Open:** "Runs on Windows, macOS and Linux" is configured as a CI matrix, but only Windows has been verified locally. It needs a green CI run.

## M9 — Scaffolder (`create-lectern`)

**Done**

- `templates/`: `blank`, `conference-talk`, `lightning-talk`, `pitch-deck` (+ `tokens.css`), `workshop` (nested modules, per-slide durations), `product-demo`, `sermon` (+ `tokens.css`).
  - All templates are data only.
  - The CLI copies them into its package at build time.
  - The scaffolder reuses the CLI's `templateDeck`/`templatesDir`. create-lectern depends on `@gracesoft/lectern-cli`, which the generated project needs anyway.
- `packages/create-lectern`:
  - Interactive flow via `@clack/prompts`: name → template → theme → JSON/MD → toggles → install? → git?
    - Every answer is also a flag (`--template --theme --format --features --install/--no-install --git/--no-git --yes --force`).
    - Prompts sit behind a `Prompter` interface and commands behind a `Runner`, so both are tested without a TTY.
  - `projectFiles()` is pure. It produces:
    - package.json with dev/build/validate scripts and `^version` devDependencies on core and CLI.
    - `lectern.config.ts` with a type-only import and `satisfies LecternConfig`.
    - `decks/main/deck.json` with `$schema`, or `deck.md`.
    - `.gitignore` (`node_modules/ dist/ .lectern/ .env .env.*`).
    - README.
    - `themes/tokens.css` when the template has tokens.
  - The package manager comes from `npm_config_user_agent` (npm/pnpm/yarn/bun). It is used for install and for the next-steps hint.
  - Git: probes with `git --version`, then runs `init`, `add` and `commit` quietly. It never runs `remote` or `push`. Missing git or a failed commit (no user.name) produces a notice, not a failure.
  - Target directory and exit codes:
    - A non-empty target (ignoring `.git` and OS clutter) is confirmed in interactive runs. In non-interactive runs it is an error (exit 1) unless `--force` is given.
    - Usage errors exit 2.
    - Cancelling exits 130 and writes nothing.
- Fixed a real, flaky bug that the full e2e run found.
  - Rapid navigation skips View Transitions, and the skipped transition's `ready` promise was rejected without a handler. This logged "AbortError: Transition was skipped" to the console.
  - `Transitioner` now handles `ready` and `updateCallbackDone`.

**Tests**

- `packages/create-lectern/test/create.test.ts` (70):
  - All 42 template × theme × format combinations scaffold, then pass the real `lectern validate` and `lectern build`.
  - Interactive answers produce the same output as flags (byte-identical trees).
  - Package manager detection, `$schema`, `.gitignore`, quoting, tokens and toggles.
  - Git yes, no and missing, plus a real git run that leaves no remote.
  - Non-empty directory (refuse, ask, `--force`), usage errors, cancel, `--yes` defaults.
  - Static data-only check of every template.
- `e2e/templates.spec.ts` (21): visual baselines for every template × built-in theme (title slide and slide 2).
  - Baselines are per platform under `e2e/__screenshots__`.
  - `updateSnapshots: 'missing'` records them on a platform that has none yet (Linux/macOS CI) instead of failing.
- Totals: 177 unit, 84 e2e.

**Decisions / deviations**

- The project's single deck is named `main`. Adding more with `lectern new deck` then gives a consistent multi-deck layout from day one.
- When `--features` is omitted, the template's own toggles are kept (e.g. `sermon` hides the counter). The interactive multiselect starts with the template's effective toggles selected.
- Template `tokens.css` is copied to `themes/tokens.css` but not wired in. It only adjusts sizes, and pointing `meta.theme` at it would drop the chosen built-in palette. The project README explains how to opt in.
- Yarn is detected too (not required by the checklist).

## M11 — Hardening, accessibility, docs and 1.0

**Done**

- **Accessibility.** `e2e/a11y.spec.ts` runs axe (WCAG 2.0/2.1/2.2 A+AA) on:
  - the example index;
  - every slide and the overview of both plain example decks;
  - the unlock screen, its error state and the unlocked deck;
  - the presenter view;
  - all 21 template × theme title slides.
  It found two real issues, both fixed:
  - Chrome text (counter, timing, section label) was below 4.5:1 in `light` (2.5:1) and `gracesoft` (2.5:1). The fix darkens them to `#6b6b78`/`#6a6496`. Gracesoft switches the chrome to `#dcd8ff` on its purple title/section slides, keyed on the deck's `data-gs-layout`. `--gs-color-chrome` vs `--gs-color-bg` was added to the theme contrast pairs, so `lectern validate` catches it in custom themes.
  - Overview buttons had an `aria-label` that did not contain their visible label (label-content-name-mismatch). The name now comes from content (`Slide` + visible number + `: title`, with screen-reader-only spans).
  The same spec also covers the polite, atomic live-region announcements (including `3.1`), predictable focus (overview focuses the current item and returns focus to the deck, navigation never focuses a hidden slide), no focus trap (Tab leaves the deck), and a keyboard-only run-through of every slide.
- **CSP and network.** `e2e/security.spec.ts`:
  - It asserts the CSP header and the built `<meta>` contain no `unsafe-*`, wildcard or remote sources. Built pages have no executable inline scripts, `<style>` or `on*` attributes.
  - A `securitypolicyviolation` listener (in every page of the context) plus a network log run across every example deck, the overview, print emulation, unlock and the presenter window: zero violations and zero non-same-origin requests.
  - A positive control proves the watcher fires.
- **Dependencies.** `pnpm audit` was clean for production deps. The 5 dev advisories (2 critical in tinypool) all came via vitest 3, so vitest moved to 4.1.12 with no test changes. Audit is now clean.
- **Tarballs.** `scripts/check-pack.mjs` (`pnpm pack:dry`, in CI) runs `npm pack --dry-run --json` per package. It checks every file against an allowlist (no src, tests, maps, env or tsconfig) and requires README, LICENSE and the key entries. It found the missing core/CLI READMEs and LICENSE files, which are now added. It handles both the npm ≤10 (array) and npm 11 (object) JSON shapes.
- **Size budget.** `scripts/check-size.mjs` (`pnpm size`, in CI) applies gzip budgets:
  - IIFE runtime: 18 KiB (14.9 now)
  - ESM index: 18 KiB (15.4)
  - model: 12 KiB (9.5)
  - crypto: 2 KiB (1.1)
  - CSS: 7 KiB (5.3)
- **Performance.** `e2e/perf.spec.ts` uses a 100-slide fixture (80 top-level + 20 vertical, each with an image, a fragment list and code):
  - DOMContentLoaded < 2 s (about 100 ms locally), no long task > 300 ms on load.
  - 400 `next()` steps with transitions on: p95 sync cost < 16 ms, max < 100 ms, no long tasks > 100 ms.
  - Lazy images: only the current slide's image is fetched, then slide 5's after navigating.
  - Print page count equals slide count for every example deck and the 100-slide fixture.
- **Real bug fixed in M9:** skipped View Transitions had an unhandled `ready` rejection. Recorded here because the perf suite now exercises it with transitions on.
- `VERSION` is injected from package.json at build time (it was hard-coded `0.1.0` and would have drifted on release).
- **Docs.**
  - New pages: `docs/deck-format.md` (JSON and Markdown reference) and `docs/versioning.md` (semver scope, schema versioning policy, 0.x → 1.0 migration notes).
  - `CHANGELOG.md` covers 1.0, and `.changeset/lectern-1-0.md` is a major changeset for all three packages.
  - New root README (pitch, quick start, keyboard table, docs index) and READMEs for core and CLI.
- **Docs site built with Lectern.** `docs/site` is a 3-deck Lectern project (getting started in MD, deck format in JSON with nested slides/columns/fragments, theming and security in MD), built with `pnpm docs:build` and checked with `pnpm docs:validate`.
- **`test/docs.test.ts` (35 tests).** It covers every fenced sample in the docs and READMEs:
  - JSON parses, complete decks validate, Markdown decks validate, CSS lints clean, TS transpiles.
  - Every `lectern` command and flag in shell samples exists in `HELP`, and every `create lectern` invocation parses.
  - Every relative link resolves, and the docs site validates and builds.
- **Release plumbing.** Each package now has `repository`, `engines: node >=20` and `publishConfig: { access: public, provenance: true }`. `.github/workflows/release.yml` is manual (`workflow_dispatch`): changesets/action with `id-token: write` and `NPM_CONFIG_PROVENANCE`. It needs the `NPM_TOKEN` secret.

**Tests:** 212 unit/integration (Vitest) + 100 e2e (Chromium locally).

**Not done here (needs the owner or a person)**

- Publish 1.0 and announce. Everything is staged: run the Release workflow once the npm org and `NPM_TOKEN` exist. If the repo moves to `GraceSoft-Dev/lectern`, update each package's `repository.url` first, because provenance checks it.
- Manual checks: VoiceOver/NVDA, real devices, cross-browser print, and the fresh-machine smoke test. Keyboard-only use is automated (`a11y.spec.ts`), but the checklist marks it manual, so it is left for a human pass.
- Firefox/WebKit runs of the new specs: those browsers aren't installed locally (installing them is a download), so they run first in CI (`LECTERN_ALL_BROWSERS=1`).
- Visual baselines exist for Windows/Chromium only. On other platforms `updateSnapshots: 'missing'` records rather than compares. Commit Linux baselines from a CI artifact to turn on regression checks there.
- "Runs on Windows, macOS and Linux": awaiting the first green CI run (I can't see Actions results here; `gh` isn't authenticated).

---

## Verification pass · 6 Dec 2026

Re-ran the full suite on a fresh Windows install of `main` (`0f1610f`), with nothing changed:

- `pnpm build`, `pnpm typecheck`, `pnpm test` (212 passed), `pnpm test:e2e` (100 passed, Chromium), `pnpm size` (all within budget), `pnpm pack:dry`, `pnpm docs:validate` (3 decks, 0 errors).
- `pnpm lint` / `pnpm format:check` are clean on tracked files. In a checkout that also has untracked folders (for example a `vendor/` left by another project), those folders are linted too. Lint from a clean clone.

Every remaining open item still needs the owner or a person: npm org and names, the GitHub org repo and domain, publishing 1.0, the manual a11y/print/smoke checks, and a green CI run across all three operating systems (Actions results aren't visible without `gh` auth).
