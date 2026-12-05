# Security model

## Content is never HTML

Every text field is inline Markdown parsed with raw HTML **disabled**. The renderer builds DOM nodes with `createElement`/`textContent` and never uses `innerHTML`. Links allow `http(s):`, `mailto:` and relative URLs only. Images allow `http(s):` and relative paths (no `javascript:` or `data:`). Speaker notes follow the same rules.

## Strict CSP

Built pages need no inline scripts or styles and load nothing from third parties:

```
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob:; ...
```

Deck data is embedded as `<script type="application/json">`, which is never executed, with `<`, `>` and `&` escaped. `lectern validate` warns about remote images and remote `url()`/`@import` in themes.

## Passphrase-protected decks

```sh
LECTERN_PASSPHRASE='a long passphrase' npx lectern build --deck board-update --encrypt
```

- **Real encryption:** AES-256-GCM with a key derived by PBKDF2-HMAC-SHA-256 (600,000 iterations, decision D5), via WebCrypto. A fresh 16-byte salt and 12-byte IV are used on every build. Tampering fails GCM authentication.
- **Everything sensitive is inside the ciphertext:** slides, titles, notes, and the slide images (decrypted to `blob:` URLs). The page `<title>` is "Protected deck" and the index page shows only the slug. Theme CSS is shipped in the clear, so don't put secrets in themes.
- **Passphrases never touch files:** they come from `LECTERN_PASSPHRASE_<SLUG>`, `LECTERN_PASSPHRASE`, a custom `passphraseEnv`, or an interactive prompt (asked twice, minimum 8 characters). Builds and `validate` fail if a passphrase-like key or the passphrase itself appears in config or deck files. The passphrase is never logged or written to output.
- **Presenter view:** a presenter window opened from an unlocked deck receives the decrypted deck from its opener via `postMessage`, so there is no second prompt. It is never sent over `BroadcastChannel`. Opening `?presenter` directly still asks for the passphrase.

### Limits

Client-side encryption protects the deck at rest on a static host. Anyone with the passphrase can read the deck, and an unlocked deck is plain DOM. Use a strong passphrase and share it out of band.

## Audience builds

`--strip-notes` (or `decks.<slug>.stripNotes`) removes every speaker note from the output and disables notes in print. Build both variants from the same deck:

```sh
lectern build --out dist-presenter
lectern build --strip-notes --out dist-audience
```

Report vulnerabilities as described in [SECURITY.md](../SECURITY.md).
