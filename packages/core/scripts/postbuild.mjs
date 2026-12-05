// Copies CSS (engine, print, tailwind tokens) and built-in themes into dist.
import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pkg = resolve(here, '..');
const dist = resolve(pkg, 'dist');
mkdirSync(resolve(dist, 'themes'), { recursive: true });
const styles = resolve(pkg, 'src/styles');
if (existsSync(styles)) {
  for (const f of readdirSync(styles)) cpSync(resolve(styles, f), resolve(dist, f));
}
const themes = resolve(pkg, '../../themes');
if (existsSync(themes)) {
  for (const f of readdirSync(themes))
    if (f.endsWith('.css')) cpSync(resolve(themes, f), resolve(dist, 'themes', f));
}
const schemaMod = resolve(dist, 'model.js');
if (existsSync(schemaMod)) {
  const { writeFileSync } = await import('node:fs');
  const m = await import('file://' + schemaMod.replace(/\\/g, '/'));
  if (m.deckJsonSchema)
    writeFileSync(resolve(dist, 'schema.json'), JSON.stringify(m.deckJsonSchema(), null, 2) + '\n');
}
