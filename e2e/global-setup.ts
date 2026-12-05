import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Builds e2e/.pages/<deck>.html from e2e/decks/*.json using the built core package. */
export default async function globalSetup(): Promise<void> {
  const here = resolve(fileURLToPath(new URL('.', import.meta.url)));
  const out = resolve(here, '.pages');
  const core = resolve(here, '../packages/core/dist');
  const model = await import(pathToFileURL(resolve(core, 'model.js')).href);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync(resolve(core, 'lectern.iife.js'), resolve(out, 'lectern.js'));
  cpSync(resolve(core, 'lectern.css'), resolve(out, 'lectern.css'));
  cpSync(resolve(here, 'decks/assets'), resolve(out, 'assets'), { recursive: true });
  cpSync(resolve(here, 'decks/themes'), resolve(out, 'themes'), { recursive: true });
  for (const f of readdirSync(resolve(here, 'decks'))) {
    if (!/\.(json|md)$/.test(f)) continue;
    const res = model.parseDeck(readFileSync(resolve(here, 'decks', f), 'utf8'), { filename: f });
    if (!res.ok) throw new Error(`${f}: ${JSON.stringify(res.errors)}`);
    writePage(out, f.replace(/\.(json|md)$/, ''), res.deck);
  }
  writeFileSync(resolve(out, 'page.css'), 'html,body{margin:0;height:100%;background:#000}\n');
  writeTemplatePages(out, model);
  writePerfPage(out, model);
  await buildExamples();
}

/** Writes a deck page that loads the shared runtime and stylesheet. */
function writePage(out: string, name: string, deck: unknown): void {
  const json = JSON.stringify(deck).replace(/</g, '\\u003c');
  writeFileSync(
    resolve(out, `${name}.html`),
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>deck</title><link rel="stylesheet" href="lectern.css"><link rel="stylesheet" href="page.css"></head><body><main id="gs-root"></main><script type="application/json" id="gs-deck">${json}</script><script src="lectern.js"></script></body></html>`,
  );
}

/** One page per starter template × built-in theme, for visual regression. */
function writeTemplatePages(out: string, model: any): void {
  const here = resolve(fileURLToPath(new URL('.', import.meta.url)));
  const templates = resolve(here, '../templates');
  for (const t of readdirSync(templates)) {
    let text: string;
    try {
      text = readFileSync(resolve(templates, t, 'deck.json'), 'utf8');
    } catch {
      continue;
    }
    for (const theme of model.BUILTIN_THEMES as string[]) {
      const input = JSON.parse(text);
      input.meta = { ...input.meta, theme };
      const res = model.parseDeck(JSON.stringify(input), { format: 'json' });
      if (!res.ok) throw new Error(`template ${t}: ${JSON.stringify(res.errors)}`);
      writePage(out, `tpl-${t}-${theme}`, res.deck);
    }
  }
}

/** 100 navigable slides (80 top-level, 20 vertical) with an image, list and code on each. */
function writePerfPage(out: string, model: any): void {
  const slide = (n: string) => ({
    title: `Slide ${n}`,
    blocks: [
      { type: 'heading', text: `Slide ${n}` },
      {
        type: 'list',
        items: ['One **bold** point', 'Two `code` point', 'Three [link](https://example.com)'],
        fragments: true,
      },
      { type: 'image', src: `assets/pixel.svg?slide=${n}`, alt: `Figure ${n}` },
      { type: 'code', lang: 'ts', code: `const n = ${JSON.stringify(n)};` },
    ],
    notes: `Notes for ${n}`,
  });
  const slides = Array.from({ length: 80 }, (_, i) => ({
    ...slide(String(i + 1)),
    children: i % 8 === 0 ? [1, 2].map((v) => slide(`${i + 1}.${v}`)) : [],
  }));
  const res = model.parseDeck(JSON.stringify({ version: 1, meta: { title: 'Perf' }, slides }), {
    format: 'json',
  });
  if (!res.ok) throw new Error(`perf deck: ${JSON.stringify(res.errors)}`);
  writePage(out, 'perf-100', res.deck);
}

export const EXAMPLE_PASSPHRASE = 'example passphrase';

/** Builds every example project with the real CLI (dist), encrypting where configured. */
export async function buildExamples(): Promise<void> {
  const here = resolve(fileURLToPath(new URL('.', import.meta.url)));
  const cli = await import(pathToFileURL(resolve(here, '../packages/cli/dist/index.js')).href);
  const examples = resolve(here, '../examples');
  process.env.LECTERN_PASSPHRASE = EXAMPLE_PASSPHRASE;
  try {
    for (const name of readdirSync(examples)) {
      const root = resolve(examples, name);
      const project = await cli.loadConfig(root);
      const quiet = { info() {}, warn() {}, error: (m: string) => console.error(m) };
      const res = await cli.build(project, {}, quiet);
      if (!res.ok) throw new Error(`example ${name} failed to build`);
    }
  } finally {
    delete process.env.LECTERN_PASSPHRASE;
  }
}
