# @gracesoft/lectern

Lectern's deck model, parser and browser runtime. You write slides as data (JSON or Markdown), and they render as a keyboard-, touch- and print-friendly deck. The runtime never touches `innerHTML` and runs under a strict CSP.

Most people should use the CLI (see [Getting started](../../README.md)). Lectern isn't published to npm: install it from the tarballs that `pnpm pack:local` writes in a clone of this repo. Use this package directly to embed decks in your own pages.

## Entry points

| Import                               | What                                                                                                                   |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `@gracesoft/lectern`                 | Runtime: `new Deck(el, model, options)`, navigation API, events, plugins, presenter sync                               |
| `@gracesoft/lectern/model`           | `parseDeck(source, { format })`, validation with located errors, JSON Schema, Markdown ⇄ JSON, theme lint and contrast |
| `@gracesoft/lectern/crypto`          | AES-256-GCM / PBKDF2 passphrase encryption (WebCrypto)                                                                 |
| `@gracesoft/lectern/lectern.iife.js` | Classic script for static pages (`window.Lectern`). Boots from `<script type="application/json" id="gs-deck">`         |
| `@gracesoft/lectern/lectern.css`     | Engine, print and built-in themes (`light`, `dark`, `gracesoft`)                                                       |
| `@gracesoft/lectern/tailwind.css`    | Exposes `--gs-*` tokens to Tailwind v4 via `@theme inline`                                                             |
| `@gracesoft/lectern/schema.json`     | JSON Schema for `deck.json` (use it as `$schema` for editor completion)                                                |

## Example

```ts
import { Deck } from '@gracesoft/lectern';
import { parseDeck } from '@gracesoft/lectern/model';
import '@gracesoft/lectern/lectern.css';

const res = parseDeck(source, { format: 'md' });
if (!res.ok) throw new Error(res.errors.map((e) => `${e.where}: ${e.message}`).join('\n'));
const deck = new Deck(document.getElementById('slides')!, res.deck);
deck.on('slidechanged', ({ position }) => console.log(position));
```

Docs: [theming](../../docs/theming.md), [features and print](../../docs/features-and-print.md), [security](../../docs/security.md), [deck format](../../docs/deck-format.md).

MIT licensed.
