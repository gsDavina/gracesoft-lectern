# Contributing to Lectern

## Setup

```sh
pnpm install
pnpm build
pnpm test          # Vitest unit + integration
pnpm test:e2e      # Playwright (run `pnpm exec playwright install` first)
```

## Layout

| Path                      | Contents                                                            |
| ------------------------- | ------------------------------------------------------------------- |
| `packages/core`           | `@gracesoft/lectern` — model, parsers, renderer, runtime            |
| `packages/cli`            | `@gracesoft/lectern-cli` — `lectern dev/build/new/validate/convert` |
| `packages/create-lectern` | `create-lectern` project scaffolder                                 |
| `themes/`                 | Built-in themes (tokens only)                                       |
| `templates/`              | Starter templates (data only: deck files and optional tokens)       |
| `examples/`               | Example projects used by end-to-end tests                           |
| `e2e/`                    | Playwright specs                                                    |

## Rules of the road

- TypeScript strict mode; `pnpm lint` and `pnpm typecheck` must pass.
- Deck content never reaches `innerHTML`. Build DOM with `textContent` / `createElement`.
- No inline scripts or styles in generated HTML (strict CSP).
- Every behaviour change ships with a test and a changeset (`pnpm changeset`).
- Templates contain data only — no scripts, no HTML.
