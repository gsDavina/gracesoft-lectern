---
'create-lectern': minor
'@gracesoft/lectern': minor
'@gracesoft/lectern-cli': minor
---

Lectern is no longer published to npm. New projects depend on the tarballs that `pnpm pack:local` writes to the clone's `packs/` folder through `file:` paths, and `create-lectern` stops with a clear message when they're missing. The new `--packs <dir>` flag points it at another folder.
