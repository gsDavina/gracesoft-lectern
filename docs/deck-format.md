# Deck format (schema v1)

A deck is data. JSON is the full format with every feature. Markdown is a quick, flat subset that converts one-way to JSON (`lectern convert`). Both are parsed into the same model, so a deck renders identically from either.

Point the `$schema` key at the published schema for completion and checks in your editor:

```json
{
  "$schema": "../../node_modules/@gracesoft/lectern/dist/schema.json",
  "version": 1,
  "meta": { "title": "My talk", "theme": "dark", "aspect": "16:9" },
  "slides": [
    {
      "title": "Hello",
      "layout": "title",
      "blocks": [
        { "type": "heading", "level": 1, "text": "Hello **Lectern**" },
        { "type": "text", "text": "Slides as data" }
      ],
      "notes": "Welcome everyone."
    },
    {
      "title": "Agenda",
      "blocks": [
        { "type": "heading", "text": "Agenda" },
        { "type": "list", "items": ["Why", "How", "Demo"], "fragments": true }
      ],
      "children": [
        { "title": "Why", "blocks": [{ "type": "text", "text": "A vertical child slide." }] }
      ]
    }
  ]
}
```

## Top level

| Key        | Type   | Notes                                                                                                                                                                                                  |
| ---------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `version`  | `1`    | Required. See [versioning](versioning.md)                                                                                                                                                              |
| `meta`     | object | `title` (required), `author`, `theme` (`light`, `dark`, `gracesoft` or a `.css` path), `aspect` (`16:9`, `4:3`, `16:10`, `1:1`), `lang` (default `en`), `transition` (`slide`, `fade`, `zoom`, `none`) |
| `features` | object | See [features and print](features-and-print.md)                                                                                                                                                        |
| `slides`   | array  | At least one slide                                                                                                                                                                                     |

## Slides

| Key          | Notes                                                                                                                                  |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `title`      | Used in the overview, announcements, section labels and the presenter view. It is not drawn on the slide. Use a heading block for that |
| `layout`     | `default`, `title`, `section`, `center`, `split`                                                                                       |
| `blocks`     | Content, in order                                                                                                                      |
| `notes`      | Speaker notes (inline Markdown)                                                                                                        |
| `transition` | Overrides `meta.transition` when entering this slide                                                                                   |
| `duration`   | Seconds. Overrides the timing estimate for this slide                                                                                  |
| `features`   | On/off per slide, e.g. `{ "counter": false }`                                                                                          |
| `id`         | Deep link: `#/<id>`                                                                                                                    |
| `children`   | Vertical slides (one level deep). Navigation order is 1 → 1.1 → 1.2 → 2                                                                |

## Blocks

Every text field accepts **inline Markdown**: `**bold**`, `*em*`, `` `code` ``, `~~strike~~`, `[links](https://…)` and line breaks. Raw HTML is never rendered.

| `type`    | Fields                                                                                        |
| --------- | --------------------------------------------------------------------------------------------- |
| `heading` | `text`, `level` (1–6, default 2)                                                              |
| `text`    | `text`                                                                                        |
| `list`    | `items`, `ordered`, `fragments` (reveal items one at a time)                                  |
| `code`    | `code`, `lang`                                                                                |
| `image`   | `src` (relative or `http(s)`), `alt` (required, may be `""` for decorative), `caption`, `fit` |
| `quote`   | `text`, `cite`                                                                                |
| `columns` | `columns`: an array of block arrays (no nested columns)                                       |

Any block can set `"fragment": true` to appear on the next step, and `id`.

## Markdown

```md
---
version: 1
title: Lightning talk
theme: gracesoft
features:
  counter:
    format: h/total
---

::: layout=title

# One big idea

Five minutes. No more.

Note: Breathe.

---

## The idea

- Say it in one sentence
- Then say it again, simpler

> Simplicity is prerequisite for reliability.
> — Edsger W. Dijkstra
```

- Frontmatter (YAML) holds `meta` keys and `features`.
- `---` on its own line separates slides. Inside code fences it is ignored.
- `::: layout=… transition=… duration=… id=…` (first line of a slide) sets slide attributes.
- The first `#` or `##` heading also becomes the slide `title`.
- `Note:` starts speaker notes, which run to the end of the slide.
- Supported blocks: headings, paragraphs, `-`/`1.` lists, `>` quotes (a final `— Name` line is the cite), fenced code, `![alt](src "caption")` images.
- Markdown is flat: no vertical children, columns or fragments. Run `lectern convert deck.md` and continue in JSON when you need those.

## Errors

Validation errors point at the exact place, for example `slide 3.2, block 1: unknown block type "imgae" (did you mean "image"?)`. Unknown keys are warnings, so a typo never fails silently.
