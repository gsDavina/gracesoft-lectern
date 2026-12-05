---
version: 1
title: Theming and security
transition: fade
---

::: layout=title

# Theming and security

Tokens, layers, CSP and encryption.

---

## A theme is tokens

```css
@layer gs-theme {
  .gs-deck {
    --gs-color-bg: #0f172a;
    --gs-color-fg: #e2e8f0;
    --gs-color-accent: #38bdf8;
  }
}
```

Set `"theme": "themes/brand.css"` in `meta`. Run `lectern validate` to check contrast.

---

## Layers keep layout safe

- `gs-engine` owns the canvas and wins
- `gs-theme` is the supported theme API
- `gs-user` is an escape hatch with no stability promise

---

## Secure by construction

- Content is never HTML: no `innerHTML`, safe URLs only
- No inline scripts or styles: strict CSP, even from `file://`
- No third-party requests at runtime

---

## Passphrase protection

```sh
LECTERN_PASSPHRASE='a long passphrase' npx lectern build --encrypt
```

AES-256-GCM with a PBKDF2-SHA-256 key (600k iterations). Slides, notes, titles and images stay inside the ciphertext.

Note: Remind people to share the passphrase out of band.

---

::: layout=center

## Audience builds

`lectern build --strip-notes` removes every speaker note from the output.
