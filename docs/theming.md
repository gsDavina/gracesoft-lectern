# Theming

Lectern splits styling into **structure** (owned by the engine) and **appearance** (owned by themes). Themes change tokens and style slot hooks. They can never move, resize or transform the slide canvas.

## Choosing a theme

```json
{ "meta": { "theme": "dark" } }
```

`meta.theme` is either a built-in name (`light`, `dark`, `gracesoft`) or a stylesheet path. A path must be relative (`themes/brand.css`) or same-origin absolute (`/themes/brand.css`). URLs, protocol-relative paths (`//cdn…`) and other schemes are rejected, and `lectern build` also rejects paths that leave the project.

## Cascade layers

```css
@layer gs-engine, gs-theme, gs-print, gs-print-user, gs-user;
```

| Layer           | Owner                                             | Supported?                  |
| --------------- | ------------------------------------------------- | --------------------------- |
| `gs-engine`     | Lectern: canvas, scaling, visibility, transitions | —                           |
| `gs-theme`      | Your theme: tokens and slot hooks                 | ✅ supported API            |
| `gs-print`      | Lectern: print output generated from tokens       | —                           |
| `gs-print-user` | Print tweaks                                      | ⚠️ unsupported escape hatch |
| `gs-user`       | Anything else                                     | ⚠️ unsupported escape hatch |

Structural engine rules are `!important` inside `gs-engine`. An important declaration in an earlier layer beats later layers and unlayered CSS, so a theme that tries to change `.gs-canvas` size, position or transform has no effect. Unlayered CSS and the `gs-user` / `gs-print-user` layers do apply to everything else. They are **unsupported**: they may break between minor versions.

## A theme file

```css
@layer gs-engine, gs-theme, gs-print, gs-print-user, gs-user;

@layer gs-theme {
  .gs-deck {
    --gs-color-bg: #0f172a;
    --gs-color-fg: #e2e8f0;
    --gs-color-accent: #38bdf8;
    --gs-font-heading: 'Inter', system-ui, sans-serif;
  }
  .gs-deck [data-gs-block='quote'] {
    font-size: 1.2em;
  }
}
```

Fonts and images must be local files. `lectern validate` warns on remote `url()` and `@import` (they are blocked by a strict CSP and make third-party requests), on unlayered theme rules, on engine selectors (`.gs-canvas`, `.gs-viewport`, `.gs-page`), and on text tokens below WCAG AA contrast.

## Tokens

| Token                                                                 | Purpose                             |
| --------------------------------------------------------------------- | ----------------------------------- |
| `--gs-color-bg`, `--gs-color-fg`                                      | Slide background and text           |
| `--gs-color-muted`                                                    | Captions, citations, secondary text |
| `--gs-color-accent`, `--gs-color-accent-fg`                           | Accent colour and text on it        |
| `--gs-color-surface`, `--gs-color-border`                             | Panels and rules                    |
| `--gs-color-link`                                                     | Links                               |
| `--gs-color-code-bg`, `--gs-color-code-fg`                            | Code blocks and inline code         |
| `--gs-color-progress`                                                 | Progress bar (defaults to accent)   |
| `--gs-color-letterbox`                                                | Area around the canvas              |
| `--gs-color-chrome`                                                   | Counter, section label, timing      |
| `--gs-font-heading`, `--gs-font-body`, `--gs-font-mono`               | Font stacks                         |
| `--gs-font-size-base`, `--gs-font-size-h1..h3`, `--gs-font-size-code` | Type scale (canvas pixels)          |
| `--gs-font-weight-heading`, `--gs-line-height`                        | Type details                        |
| `--gs-slide-padding`, `--gs-block-gap`                                | Spacing                             |
| `--gs-radius-sm`, `--gs-radius-md`, `--gs-radius-lg`                  | Corner radii                        |
| `--gs-progress-height`, `--gs-chrome-font-size`                       | Chrome sizing                       |
| `--gs-transition-duration`                                            | Slide transition length             |
| `--gs-print-margin`                                                   | Inset of the slide on printed pages |

### Tailwind CSS v4

```css
@import 'tailwindcss';
@import '@gracesoft/lectern/tailwind.css';
```

Every token becomes a Tailwind theme value (`bg-gs-bg`, `text-gs-accent`, `font-gs-heading`, `rounded-gs-md`, `p-gs-slide`, …). Host pages and theme authors then share one vocabulary. Decks themselves do not accept utility classes (decision D3).

## Slot hooks (medium tier)

Style these attributes from `@layer gs-theme`:

| Hook                                                                             | Element                              |
| -------------------------------------------------------------------------------- | ------------------------------------ |
| `.gs-slide[data-gs-slide-layout="default                                         | title                                | section   | center  | split"]` | A slide, by layout |
| `[data-gs-block="heading                                                         | text                                 | list      | code    | image    | quote              | columns"]` | A block |
| `[data-gs-fragment]`, `[data-gs-fragment][data-gs-visible]`                      | Fragments, hidden and shown          |
| `[data-gs-column]`, `[data-gs-columns="2                                         | 3                                    | 4"]`      | Columns |
| `pre[data-gs-lang="ts"]`                                                         | Code block by language               |
| `img[data-gs-fit="contain                                                        | cover"]`                             | Image fit |
| `.gs-deck[data-gs-h="3"][data-gs-v="1"]`                                         | The deck while on slide 3.1          |
| `.gs-progress`, `.gs-counter`, `.gs-section-label`, `.gs-vertical`, `.gs-timing` | Chrome elements (outside the canvas) |
