# Security Policy

Lectern treats security as a feature: deck content is never rendered as HTML, built decks run under a strict Content Security Policy, and passphrase protection uses real encryption (AES-GCM with a PBKDF2-derived key), never a JavaScript check.

## Supported versions

Only the latest minor release receives security fixes before 1.0. After 1.0, the latest major receives fixes.

## Reporting a vulnerability

Please **do not** open a public issue. Email **security@gracesoft.dev** with:

- a description of the issue and its impact,
- steps or a deck file that reproduces it,
- the Lectern version and browser.

We aim to acknowledge reports within 3 working days and to ship a fix or mitigation within 30 days. We will credit reporters who wish to be credited.

## Scope

In scope: XSS through deck content, CSP bypasses in built output, weaknesses in passphrase-protected builds, path traversal in the CLI, and leaks of notes or content from audience/encrypted builds.
