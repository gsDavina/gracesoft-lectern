// Assembles CSS into dist: lectern.css = engine + print + built-in themes; also copies
// each part, the Tailwind token contract and the JSON Schema.
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pkg = resolve(here, '..');
const dist = resolve(pkg, 'dist');
const styles = resolve(pkg, 'src/styles');
const themes = resolve(pkg, '../../themes');
mkdirSync(resolve(dist, 'themes'), { recursive: true });

for (const f of readdirSync(styles)) cpSync(resolve(styles, f), resolve(dist, f));
const themeFiles = readdirSync(themes)
  .filter((f) => f.endsWith('.css'))
  .sort();
for (const f of themeFiles) cpSync(resolve(themes, f), resolve(dist, 'themes', f));

const parts = [
  readFileSync(resolve(styles, 'engine.css'), 'utf8'),
  readFileSync(resolve(styles, 'print.css'), 'utf8'),
  ...themeFiles.map((f) => readFileSync(resolve(themes, f), 'utf8')),
];
writeFileSync(resolve(dist, 'lectern.css'), parts.join('\n'));

const m = await import(pathToFileURL(resolve(dist, 'model.js')).href);
writeFileSync(resolve(dist, 'schema.json'), JSON.stringify(m.deckJsonSchema(), null, 2) + '\n');
