# GraceSoft Lectern — Implementation Progress

Running log of implementation work against `01-milestones.md` and `02-test-checklist.md`. Newest entries at the bottom of each milestone section; the summary table is kept current.

## Summary

| Milestone | State | Notes |
|---|---|---|
| M0 Foundations | ✅ Done (owner items open) | npm org / GitHub org / domain need the owner |
| M1 Deck model | ⏳ | |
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
