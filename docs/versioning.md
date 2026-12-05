# Versioning and migration

## Packages

`@gracesoft/lectern`, `@gracesoft/lectern-cli` and `create-lectern` are released together with one version number ([Changesets](https://github.com/changesets/changesets), fixed group) and follow [semver](https://semver.org).

| Change                                                                                                 | Release |
| ------------------------------------------------------------------------------------------------------ | ------- |
| New block type, layout, feature option, CLI flag or theme token (old decks unaffected)                 | minor   |
| Bug fix, visual fix inside the theme contract, performance                                             | patch   |
| Removing or renaming anything in the deck schema, the `--gs-*` token contract, CLI flags or the JS API | major   |
| Changes to unsupported escape hatches (`gs-user`, `gs-print-user`, internal class names)               | any     |

The bundle size budget (`pnpm size`) and the strict-CSP guarantee are part of the contract. Breaking either one is treated as a bug.

## Deck schema

Every deck declares `"version": 1`.

- **Additive changes stay in the same schema version.** New optional keys and new enum values (block types, layouts, transitions) are added to v1. Older Lectern releases report unknown keys as warnings and unknown enum values as errors with a clear message, so a newer deck never renders silently wrong on an older runtime.
- **A breaking change creates a new schema version** (`2`) and a new **major** package release. That release:
  - keeps reading the previous schema version for at least one major release, upgrading it in memory;
  - ships `lectern migrate` to rewrite deck files, and documents each change below;
  - rejects an unsupported version with an actionable error (`unsupported deck version 3; this Lectern supports version 1, 2. Upgrade @gracesoft/lectern or see the migration notes.`).
- The published JSON Schema (`@gracesoft/lectern/schema.json`) always matches the package version that ships it. Pin your `$schema` to `node_modules` (the scaffolder does this) to keep editor checks in step with the runtime you build with.

## Migration notes

### 0.x → 1.0

1.0 is the first stable release, and there are no breaking changes from 0.1. Notes for early adopters:

- Hash deep links are 1-based: `#/3/2` is slide 3, child 2.
- `prefers-reduced-motion: reduce` turns slide transitions and fragment animation off.
- Built-in theme chrome colours (counter, timing and section label) were darkened in `light` and `gracesoft` to meet WCAG AA 4.5:1. `lectern validate` now also warns when a custom theme's `--gs-color-chrome` is below 4.5:1 against `--gs-color-bg`.
