# Multi-deck example

Three decks sharing one config, one shared theme and one `assets/` folder:

- `keynote`: JSON, nested slides, fragments, a custom shared theme (`themes/ocean.css`) that overrides the project theme.
- `lightning`: Markdown, inherits the project theme (`gracesoft`).
- `secret`: encrypted at build time (`decks.secret.encrypt` in the config). Its image travels inside the ciphertext.

```sh
LECTERN_PASSPHRASE='example passphrase' npx lectern build
npx lectern dev
```
