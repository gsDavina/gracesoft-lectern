# GraceSoft Lectern — Test Checklist

Companion to `MILESTONES.md`. Each section maps to a milestone. Tick an item when an automated test covers it, or mark it **(manual)** where automation isn't practical.

**Tooling:** Vitest (unit, integration) · Playwright (end-to-end, visual regression, cross-browser) · axe-core (accessibility)

**Browsers:** Chromium, Firefox and WebKit (latest stable); mobile Safari and Chrome on Android for touch.

---

## M1 — Deck model and schema

### Parsing

- [x] A valid JSON deck parses into the internal model
- [x] A valid Markdown deck parses into the internal model
- [x] Equivalent JSON and Markdown fixtures produce identical models
- [x] YAML frontmatter maps to `meta` and `features`
- [x] `---` separators create slides; a separator inside a code block does not
- [x] `Note:` lines become `notes` and are removed from slide content
- [x] Empty deck produces a clear error
- [x] UTF-8 content renders correctly (CJK, emoji, right-to-left text)

### Validation

- [x] Missing `version` is rejected
- [x] Unsupported `version` is rejected with an upgrade hint
- [x] Nesting deeper than 2 levels is rejected, with the slide path
- [x] Unknown block type is rejected, with the slide path and a "did you mean" suggestion
- [x] Unknown top-level keys warn rather than fail
- [x] Invalid `features` values (e.g. unknown counter format) are rejected
- [x] Exported JSON Schema matches the Zod schema (snapshot)

### Content safety

- [x] Raw HTML in inline Markdown is escaped, not rendered (`<b>`, `<div>`)
- [x] `<script>` tags render as text
- [x] Event-handler payloads (`<img src=x onerror=...>`) render as text
- [x] `javascript:` and `data:` link URLs are stripped or neutralised
- [x] Image `src` with `javascript:` is rejected
- [x] Markdown link titles and alt text are escaped

### Style path

- [x] Relative theme path is accepted
- [x] Same-origin absolute path is accepted
- [x] Cross-origin URL is rejected
- [x] Protocol-relative URL (`//evil.example`) is rejected
- [ ] Path traversal outside the project (`../../`) is rejected at build time

### Navigation order

- [x] Resolver returns 1 → 1.1 → 1.2 → 2 for nested decks
- [x] Decks with no children resolve linearly
- [ ] The same resolver output is used by presenter preview, print order and counter (shared-utility test)

---

## M2 — Renderer and navigation

- [x] Canvas scales to fit at common viewports (1366×768, 1920×1080, 2560×1440, 390×844)
- [x] Aspect ratio is preserved with letterboxing; no content clipping
- [x] Every block type renders with its `data-gs-block` hook
- [x] Right/Left arrows move between top-level slides
- [x] Down/Up arrows move between child slides
- [x] Space and Page Down advance in navigation order
- [x] Home/End jump to first/last slide
- [x] Swipe gestures navigate on touch devices
- [x] URL hash updates on navigation
- [x] Loading `#/3/2` opens that slide directly
- [x] Invalid hash (`#/99/9`) falls back to the first slide without errors
- [x] Browser back/forward follows slide history
- [x] Fragments reveal one at a time, and reverse correctly
- [x] Esc opens the overview grid; selecting a slide navigates to it
- [x] Runtime API: `next()`, `prev()`, `goTo()` and emitted events behave as documented
- [x] No console errors across a full run-through of every example deck

---

## M3 — Theming

- [ ] Each built-in theme renders every template correctly (visual regression snapshots)
- [ ] Changing a token updates the expected elements only
- [ ] A theme attempting to set canvas size, position or transform has no effect (engine layer wins)
- [ ] Slot-hook styling applies to the intended blocks only
- [ ] `@layer gs-user` overrides apply but are flagged as unsupported in docs
- [ ] Theme with remote `url()` triggers a `validate` warning
- [ ] Missing theme file produces a clear error, not a blank deck
- [ ] Built-in themes meet WCAG AA contrast for text tokens

---

## M4 — Transitions and motion

- [x] Each preset (`fade`, `slide`, `zoom`, `none`) animates forwards and backwards
- [x] Transitions work across both depths (horizontal and vertical)
- [x] Per-slide transition overrides the deck default
- [x] `prefers-reduced-motion: reduce` disables or shortens motion
- [x] Browsers without View Transitions fall back cleanly
- [x] Rapid key presses during a transition don't skip slides or desync state
- [x] Fragment animations complete before the next fragment can trigger

---

## M5 — Toggleable features

- [ ] Progress bar reflects top-level position only
- [ ] `hideOnFirst: true` hides the bar on slide 1 and shows it from slide 2
- [ ] Vertical indicator appears only on slides with children
- [ ] Counter formats render correctly: `h/total`, `h.v`, `h.v/total`
- [ ] Presenting-time estimate matches the formula for fixture decks
- [ ] Per-slide `duration` overrides the estimate
- [ ] Section label shows the parent `title`; absent when the parent has no title
- [ ] Every feature can be disabled at project, deck and slide level
- [ ] Toggling features causes no layout shift on the canvas (visual regression)

---

## M6 — Presenter view and speaker notes

- [ ] Presenter window opens from a keyboard shortcut and a button
- [ ] Navigating in the audience window updates the presenter window
- [ ] Navigating in the presenter window updates the audience window
- [ ] "Next slide" preview follows the shared navigation order, including child slides
- [ ] Notes render with inline Markdown and HTML escaped
- [ ] Clock and elapsed timer run; timer can be paused/reset
- [ ] Elapsed vs estimated time indicator is accurate
- [ ] Works on static hosting and on `file://`
- [ ] Closing and reopening the presenter window resyncs to the current slide
- [ ] Popup blocked: user sees a clear message **(manual + e2e)**

---

## M7 — Print stylesheet

- [ ] One slide per printed page
- [ ] `@page` size matches the deck aspect ratio
- [ ] All fragments visible in print
- [ ] No transitions or animations in print
- [ ] Vertical slides appear in navigation order
- [ ] Backgrounds on/off option works (`print-color-adjust`)
- [ ] Page numbers on/off option works
- [ ] Notes modes render correctly: `none`, `below`, `handout`
- [ ] Page count matches slide count for every example deck
- [ ] Print output in Chromium, Firefox and WebKit **(manual spot check)**

---

## M8 — CLI and multi-deck projects

- [ ] `lectern dev` serves all decks and hot-reloads on deck and theme edits
- [ ] `lectern build` outputs `dist/<slug>/` for every deck
- [ ] `lectern build --deck <slug>` builds only that deck
- [ ] Optional index page lists every deck with working links
- [ ] Config cascade: deck `meta` overrides project config; slide overrides deck
- [ ] Shared `themes/` and `assets/` resolve from any deck
- [ ] Deck-local `assets/` take precedence over shared assets with the same name
- [ ] `lectern new deck <name>` creates a valid deck; duplicate names are rejected
- [ ] `lectern validate` exits non-zero on errors and zero on warnings-only
- [ ] `lectern validate` flags a passphrase found in config or deck files
- [ ] `lectern convert` produces a JSON deck that renders identically to the Markdown source
- [ ] CLI help text and error messages are accurate for every command
- [ ] Runs on Windows, macOS and Linux (CI matrix)

---

## M9 — Scaffolder (`create-lectern`)

- [ ] Interactive flow completes with defaults
- [ ] Every template × theme × format (JSON/Markdown) combination scaffolds, builds and validates
- [ ] Non-interactive flags produce the same output as the interactive flow
- [ ] Correct package manager is detected and used (npm, pnpm, bun)
- [ ] Generated files include a valid `$schema` reference
- [ ] `.gitignore` contains `node_modules/`, `dist/` and `.env`
- [ ] Git init: repository created and initial commit made when chosen
- [ ] Git init declined: no `.git` directory
- [ ] Git not installed: scaffolder continues with a clear notice
- [ ] No git remote is ever created
- [ ] Scaffolding into a non-empty directory asks before overwriting
- [ ] Templates contain no scripts or HTML (static check over `templates/`)

---

## M10 — Passphrase protection and audience builds

### Encryption

- [ ] Encrypted build output contains no plaintext slide content, titles or notes (grep test over `dist/`)
- [ ] Correct passphrase unlocks and renders the deck
- [ ] Wrong passphrase shows an error and reveals nothing
- [ ] Tampered ciphertext fails to decrypt (AES-GCM authentication)
- [ ] Each build uses a fresh random salt and IV
- [ ] Key derivation parameters meet the chosen minimum (D5)
- [ ] Passphrase is never written to build output, logs or source maps
- [ ] Passphrase accepted from interactive prompt and from environment variable
- [ ] Passphrase in deck or config files is refused at build time

### Presenter and notes

- [ ] Presenter window opens on an unlocked deck without a second prompt
- [ ] `--strip-notes` output contains no notes text (grep test)
- [ ] Audience build and presenter build can be produced from the same deck
- [ ] Per-deck passphrase and strip-notes settings apply independently in multi-deck projects

### Unlock UX

- [ ] Unlock screen is keyboard accessible and labelled
- [ ] Repeated wrong attempts don't freeze the page

---

## M11 — Hardening and release

### Accessibility

- [ ] axe-core reports no violations on every example deck and the presenter view
- [ ] Slide changes are announced via `aria-live`
- [ ] Focus moves predictably on navigation; no focus traps
- [ ] Full deck usable with keyboard only **(manual)**
- [ ] Screen reader pass with VoiceOver and NVDA **(manual)**

### Security

- [ ] Decks run under a strict CSP: `default-src 'self'`, no `unsafe-inline`, no `unsafe-eval`
- [ ] No third-party network requests at runtime (network log check)
- [ ] Dependency audit clean (`pnpm audit`); lockfile committed
- [ ] Published tarballs contain only intended files (`npm pack --dry-run` check)

### Performance

- [ ] Core bundle stays within the agreed size budget (CI check)
- [ ] 100-slide fixture deck loads and navigates without jank
- [ ] Large images are lazy-loaded off-screen

### Release

- [ ] Docs site builds and every code sample runs
- [ ] Changelog and migration notes written
- [ ] Packages publish under `@gracesoft` with provenance
- [ ] Fresh-machine smoke test: `npm create lectern@latest` → build → open deck **(manual)**
