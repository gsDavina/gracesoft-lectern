import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseDeck } from '@gracesoft/lectern/model';
import { dev, loadConfig } from '../src/index.js';
import { createLogger } from '../src/log.js';
import { deck, payload, read, run, slide, tempProject } from './helpers.js';

const threeDecks = () =>
  tempProject({
    'lectern.config.ts': `export default { title: 'My talks', meta: { theme: 'dark', aspect: '4:3' }, features: { counter: { format: 'h.v' } } };`,
    'themes/brand.css': '@layer gs-theme { .gs-deck { --gs-color-accent: #123456; } }',
    'assets/logo.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
    'assets/shared.svg': '<svg xmlns="http://www.w3.org/2000/svg"><!--shared--></svg>',
    'decks/alpha/deck.json': deck('Alpha', [
      slide('A1', { blocks: [{ type: 'image', src: 'assets/logo.svg', alt: 'Logo' }] }),
      slide('A2', { features: { counter: false } }),
    ]),
    'decks/beta/deck.md':
      '---\nversion: 1\ntitle: Beta\ntheme: themes/brand.css\naspect: "16:9"\n---\n# B1\n---\n# B2',
    'decks/gamma/deck.json': deck('Gamma', [
      slide('G1', { blocks: [{ type: 'image', src: 'assets/shared.svg', alt: '' }] }),
    ]),
    'decks/gamma/assets/shared.svg': '<svg xmlns="http://www.w3.org/2000/svg"><!--gamma--></svg>',
  });

describe('lectern build', () => {
  it('outputs dist/<slug>/ for every deck, plus an index page with working links', async () => {
    const root = threeDecks();
    const r = await run(root, 'build');
    expect(r.code).toBe(0);
    for (const slug of ['alpha', 'beta', 'gamma']) {
      for (const f of ['index.html', 'lectern.js', 'lectern.css', 'page.css']) {
        expect(existsSync(join(root, 'dist', slug, f)), `${slug}/${f}`).toBe(true);
      }
    }
    const index = read(root, 'dist/index.html');
    expect(index).toContain('<title>My talks</title>');
    const links = [...index.matchAll(/href="([^"]+\/index\.html)"/g)].map((m) => m[1]!);
    expect(links).toEqual(['alpha/index.html', 'beta/index.html', 'gamma/index.html']);
    for (const l of links) expect(existsSync(join(root, 'dist', l))).toBe(true);
    expect(index).toContain('Alpha');
  });

  it('every page links the Lectern icon; a deck can supply its own favicon.svg', async () => {
    const root = threeDecks();
    writeFileSync(
      join(root, 'decks/gamma/favicon.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg"><!--own--></svg>',
    );
    expect((await run(root, 'build')).code).toBe(0);
    for (const page of ['index.html', 'alpha/index.html', 'beta/index.html', 'gamma/index.html']) {
      expect(read(root, `dist/${page}`), page).toContain(
        '<link rel="icon" href="favicon.svg" type="image/svg+xml">',
      );
    }
    for (const icon of ['favicon.svg', 'alpha/favicon.svg', 'beta/favicon.svg']) {
      const svg = read(root, `dist/${icon}`);
      expect(svg, icon).toContain('#372aac');
      expect(svg, icon).not.toContain('<style');
    }
    expect(read(root, 'dist/gamma/favicon.svg')).toContain('own');
  });

  it('--deck <slug> builds only that deck', async () => {
    const root = threeDecks();
    const r = await run(root, 'build', '--deck', 'beta');
    expect(r.code).toBe(0);
    expect(readdirSync(join(root, 'dist'))).toEqual(['beta']);
    expect((await run(root, 'build', '--deck', 'nope')).code).toBe(1);
  });

  it('applies the config cascade: project → deck meta → slide', async () => {
    const root = threeDecks();
    await run(root, 'build');
    const alpha = payload(read(root, 'dist/alpha/index.html'));
    expect(alpha.meta.theme).toBe('dark'); // project
    expect(alpha.meta.aspect).toBe('4:3'); // project
    expect(alpha.features.counter.format).toBe('h.v'); // project
    expect(alpha.slides[1].features).toEqual({ counter: false }); // slide
    const beta = payload(read(root, 'dist/beta/index.html'));
    expect(beta.meta.theme).toBe('themes/brand.css'); // deck overrides project
    expect(beta.meta.aspect).toBe('16:9');
  });

  it('resolves shared themes/assets from any deck; deck-local assets take precedence', async () => {
    const root = threeDecks();
    await run(root, 'build');
    expect(read(root, 'dist/beta/themes/brand.css')).toContain('#123456');
    expect(read(root, 'dist/alpha/assets/logo.svg')).toContain('<svg');
    expect(read(root, 'dist/alpha/assets/shared.svg')).toContain('shared');
    expect(read(root, 'dist/gamma/assets/shared.svg')).toContain('gamma');
  });

  it('writes pages with no inline scripts or styles and a strict CSP', async () => {
    const root = threeDecks();
    await run(root, 'build');
    const html = read(root, 'dist/alpha/index.html');
    expect(html).toContain(`content="default-src 'self'; script-src 'self'; style-src 'self';`);
    expect(html).not.toMatch(/<script>(?!<)/);
    expect(html).not.toMatch(/\sstyle=/);
    expect(html).not.toMatch(/<style/);
    const scripts = [...html.matchAll(/<script([^>]*)>/g)].map((m) => m[1]!.trim());
    expect(scripts).toEqual(['type="application/json" id="gs-deck"', 'src="lectern.js"']);
  });

  it('escapes </script> in deck content so it cannot break out of the data block', async () => {
    const root = tempProject({
      'decks/x/deck.json': deck('X', [
        { blocks: [{ type: 'text', text: '</script><script>alert(1)</script>' }] },
      ]),
    });
    await run(root, 'build');
    const html = read(root, 'dist/x/index.html');
    expect(html.match(/<\/script>/g)).toHaveLength(2);
    expect(payload(html).slides[0].blocks[0].text).toBe('</script><script>alert(1)</script>');
  });

  it('rejects path traversal outside the project at build time', async () => {
    const root = tempProject({
      'decks/x/deck.json': deck('X', [slide('x')], {
        meta: { title: 'X', theme: '../../../outside.css' },
      }),
      'decks/y/deck.json': deck('Y', [
        { blocks: [{ type: 'image', src: '../../../../etc/passwd.png', alt: '' }] },
      ]),
    });
    const r = await run(root, 'build');
    expect(r.code).toBe(1);
    expect(r.err).toMatch(
      /x: meta\.theme: "\.\.\/\.\.\/\.\.\/outside\.css" points outside the deck/,
    );
    expect(r.err).toMatch(/y: slide 1, block 1: .*points outside the deck/);
    expect(existsSync(join(root, 'dist', 'x', 'index.html'))).toBe(false);
  });

  it('fails clearly on a missing theme file', async () => {
    const root = tempProject({
      'decks/x/deck.json': deck('X', [slide('x')], {
        meta: { title: 'X', theme: 'themes/missing.css' },
      }),
    });
    const r = await run(root, 'build');
    expect(r.code).toBe(1);
    expect(r.err).toContain('theme file "themes/missing.css" not found');
  });
});

describe('lectern new deck', () => {
  it('creates a valid deck with a $schema reference; duplicates are rejected', async () => {
    const root = tempProject({ 'lectern.config.json': '{}' });
    const r = await run(root, 'new', 'deck', 'My First Talk');
    expect(r.code).toBe(0);
    const file = join(root, 'decks', 'my-first-talk', 'deck.json');
    const json = JSON.parse(readFileSync(file, 'utf8'));
    expect(json.$schema).toBe('../../node_modules/@gracesoft/lectern/dist/schema.json');
    expect(json.meta.title).toBe('My First Talk');
    expect(parseDeck(readFileSync(file, 'utf8')).ok).toBe(true);
    expect((await run(root, 'validate')).code).toBe(0);
    const dup = await run(root, 'new', 'deck', 'my first talk');
    expect(dup.code).toBe(1);
    expect(dup.err).toContain('a deck named "my-first-talk" already exists');
  });

  it('supports --format md and --template', async () => {
    const root = tempProject({ 'lectern.config.json': '{}' });
    expect((await run(root, 'new', 'deck', 'notes', '--format', 'md')).code).toBe(0);
    const md = read(root, 'decks/notes/deck.md');
    expect(md).toMatch(/^---\nversion: 1\n/);
    expect(parseDeck(md, { format: 'md' }).ok).toBe(true);
    const bad = await run(root, 'new', 'deck', 'x', '--template', 'nope');
    expect(bad.code).toBe(1);
    expect(bad.err).toContain('unknown template "nope"');
  });
});

describe('lectern validate', () => {
  it('exits non-zero on errors and zero on warnings only', async () => {
    const warnOnly = tempProject({
      'decks/w/deck.json': {
        ...deck('W', [{ blocks: [{ type: 'image', src: 'https://example.com/x.png', alt: '' }] }]),
        extraKey: true,
      },
    });
    const w = await run(warnOnly, 'validate');
    expect(w.code).toBe(0);
    expect(w.err).toContain('unknown key "extraKey"');
    expect(w.err).toContain('remote image "https://example.com/x.png"');
    const bad = tempProject({
      'decks/b/deck.json': { version: 1, slides: [{ blocks: [{ type: 'colums' }] }] },
    });
    const e = await run(bad, 'validate');
    expect(e.code).toBe(1);
    expect(e.err).toContain(
      'b: slide 1, block 1: unknown block type "colums" (did you mean "columns"?)',
    );
  });

  it('warns on theme files with remote url() and low contrast', async () => {
    const root = tempProject({
      'themes/t.css': `@layer gs-theme { .gs-deck { --gs-color-fg: #777777; --gs-color-bg: #888888; background: url(https://cdn.example/bg.png); } }`,
      'decks/t/deck.json': deck('T', [slide('t')], { meta: { title: 'T', theme: 'themes/t.css' } }),
    });
    const r = await run(root, 'validate');
    expect(r.code).toBe(0);
    expect(r.err).toContain('remote url(https://cdn.example/bg.png)');
    expect(r.err).toMatch(/--gs-color-fg on --gs-color-bg has contrast/);
  });

  it('flags a passphrase found in config or deck files', async () => {
    const inConfig = tempProject({
      'lectern.config.ts': `export default { decks: { a: { encrypt: true, passphrase: 'hunter22' } } };`,
      'decks/a/deck.json': deck('A', [slide('a')]),
    });
    const r1 = await run(inConfig, 'validate');
    expect(r1.code).toBe(1);
    expect(r1.err).toContain('"passphrase" found in lectern.config.ts');
    const inDeck = tempProject({
      'decks/a/deck.md': '---\nversion: 1\npassword: hunter22\n---\n# A',
    });
    const r2 = await run(inDeck, 'validate');
    expect(r2.code).toBe(1);
    expect(r2.err).toContain('"password" found in decks/a/deck.md');
  });
});

describe('lectern convert', () => {
  it('produces a JSON deck that renders identically to the Markdown source', async () => {
    const md = readFileSync(join(__dirname, '../../core/test/fixtures/equivalent.md'), 'utf8');
    const root = tempProject({ 'decks/talk/deck.md': md });
    const r = await run(root, 'convert', join(root, 'decks/talk/deck.md'));
    expect(r.code).toBe(0);
    const json = read(root, 'decks/talk/deck.json');
    expect(JSON.parse(json).$schema).toContain('schema.json');
    const a = parseDeck(md, { format: 'md' });
    const b = parseDeck(json);
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) expect(b.deck).toEqual(a.deck);
    expect((await run(root, 'convert', join(root, 'decks/talk/deck.md'))).code).toBe(1);
    expect((await run(root, 'convert', join(root, 'decks/talk/deck.md'), '--force')).code).toBe(0);
  });
});

describe('help and errors', () => {
  it('prints help listing every command and option', async () => {
    const r = await run(tempProject({}), 'help');
    expect(r.code).toBe(0);
    for (const s of [
      'dev',
      'build',
      '--deck',
      '--strip-notes',
      '--encrypt',
      'new deck',
      '--template',
      'validate',
      'convert',
      '--force',
    ]) {
      expect(r.out).toContain(s);
    }
  });
  it('reports unknown commands and options with exit code 2', async () => {
    const root = tempProject({});
    const a = await run(root, 'publish');
    expect(a.code).toBe(2);
    expect(a.err).toContain('unknown command "publish"');
    const b = await run(root, 'build', '--bogus');
    expect(b.code).toBe(2);
    expect(b.err).toMatch(/Unknown option '--bogus'/);
    const c = await run(root, 'new', 'deck');
    expect(c.code).toBe(2);
    expect(c.err).toContain('usage: lectern new deck <name>');
    expect((await run(root, 'build')).err).toContain(
      'No decks found. Create one with: lectern new deck <name>',
    );
  });
  it('prints the version', async () => {
    const r = await run(tempProject({}), '--version');
    expect(r.out).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe('lectern dev', () => {
  it('serves all decks and hot-reloads on deck and theme edits', async () => {
    const root = threeDecks();
    const project = await loadConfig(root);
    const server = await dev(project, { port: 0 }, createLogger({ quiet: true }));
    try {
      const index = await (await fetch(server.url)).text();
      expect(index).toContain('alpha/index.html');
      const res = await fetch(`${server.url}alpha/`);
      expect(res.headers.get('content-security-policy')).toContain("script-src 'self'");
      const html = await res.text();
      expect(html).toContain('/__lectern/reload.js');
      expect(payload(html).slides[0].title).toBe('A1');

      // Subscribe to the reload stream, then edit the deck.
      const ctrl = new AbortController();
      const stream = await fetch(`${server.url}__lectern/events`, { signal: ctrl.signal });
      const reader = stream.body!.getReader();
      const gotReload = (async () => {
        let text = '';
        while (!text.includes('event: reload'))
          text += new TextDecoder().decode((await reader.read()).value);
        return true;
      })();
      const rebuilt = server.rebuilt();
      writeFileSync(
        join(root, 'decks/alpha/deck.json'),
        JSON.stringify(deck('Alpha', [slide('Edited')])),
      );
      await rebuilt;
      expect(await gotReload).toBe(true);
      expect(payload(await (await fetch(`${server.url}alpha/`)).text()).slides[0].title).toBe(
        'Edited',
      );

      const rebuilt2 = server.rebuilt();
      writeFileSync(
        join(root, 'themes/brand.css'),
        '@layer gs-theme { .gs-deck { --gs-color-accent: #abcdef; } }',
      );
      await rebuilt2;
      expect(await (await fetch(`${server.url}beta/themes/brand.css`)).text()).toContain('#abcdef');
      ctrl.abort();
    } finally {
      await server.close();
    }
  });
});
