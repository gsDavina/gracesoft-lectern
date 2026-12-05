# Features and print

## Toggleable features

```json
{
  "features": {
    "progress": { "hideOnFirst": true },
    "verticalIndicator": true,
    "counter": { "format": "h.v/total" },
    "timing": { "wordsPerMinute": 130, "secondsPerSlide": 20 },
    "sectionLabel": true
  }
}
```

Each feature accepts `true`/`false` or an object (`enabled` plus options).

| Feature             | What it shows                                                                                              | Default       |
| ------------------- | ---------------------------------------------------------------------------------------------------------- | ------------- |
| `progress`          | Bar for top-level position (children don't move it). `hideOnFirst` hides it on slide 1.                    | on            |
| `verticalIndicator` | Dots when the current slide has children                                                                   | on            |
| `counter`           | `h/total` (`3/10`), `h.v` (`3.2`) or `h.v/total` (`3.2/10`)                                                | on, `h/total` |
| `timing`            | Estimated time left. Per slide: `secondsPerSlide + words ÷ wordsPerMinute × 60`, or the slide's `duration` | off           |
| `sectionLabel`      | Parent slide title on child slides                                                                         | on            |

**Cascade:** project config (`lectern.config.*` → `features`) → deck `features` → slide `features`. At slide level only on/off is allowed:

```json
{ "title": "Demo", "features": { "counter": false, "progress": false } }
```

Chrome sits outside the slide canvas, so toggling features never shifts slide layout.

## Print and PDF

Print the deck from the browser (Ctrl/Cmd+P → Save as PDF). Lectern prints:

- one slide per page, with the page sized to the deck aspect ratio (named `@page`s, e.g. 1920×1080 px for 16:9),
- slides in navigation order (1 → 1.1 → 1.2 → 2),
- every fragment visible, with no transitions or animations.

Options (deck `features.print`):

| Option        | Values                                                                                                | Default |
| ------------- | ----------------------------------------------------------------------------------------------------- | ------- |
| `backgrounds` | `true` / `false` (`print-color-adjust`)                                                               | `true`  |
| `pageNumbers` | `true` / `false`                                                                                      | `true`  |
| `notes`       | `none`, `below` (taller page, notes under the slide), `handout` (A4 portrait, small slide plus notes) | `none`  |

The only print token is `--gs-print-margin`. Anything else goes in `@layer gs-print-user`, which is **unsupported**.

In Chromium, enable "Background graphics" in the print dialog if backgrounds are missing.
