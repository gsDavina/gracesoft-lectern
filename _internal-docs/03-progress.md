# GraceSoft Lectern — Implementation Progress

Running log of implementation work against `01-milestones.md` and `02-test-checklist.md`. Newest entries at the bottom of each milestone section; the summary table is kept current.

## Summary

| Milestone | State | Notes |
|---|---|---|
| M0 Foundations | ✅ Done (owner items open) | npm org / GitHub org / domain need the owner |
| M1 Deck model | ✅ Done | traversal check lands with the CLI (M8) |
| M2 Renderer | ⏳ | |
| M3 Theming | ⏳ | |
| M4 Transitions | ⏳ | |
| M5 Features | ⏳ | |
| M6 Presenter | ⏳ | |
| M7 Print | ⏳ | |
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
