import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseDeck, validateDeck, navOrder, deckJsonSchema, type Deck } from '../src/model';

const fx = (f: string) => readFileSync(resolve(__dirname, 'fixtures', f), 'utf8');
function ok(res: ReturnType<typeof parseDeck>): Deck {
  if (!res.ok) throw new Error(res.errors.map((e) => `${e.where}: ${e.message}`).join('\n'));
  return res.deck;
}
function errs(res: ReturnType<typeof parseDeck>): string[] {
  expect(res.ok).toBe(false);
  return res.ok ? [] : res.errors.map((e) => (e.where ? `${e.where}: ${e.message}` : e.message));
}
const deck = (slides: unknown[], extra: Record<string, unknown> = {}) =>
  JSON.stringify({ version: 1, meta: { title: 'T' }, slides, ...extra });

describe('parsing', () => {
  it('parses a valid JSON deck into the internal model', () => {
    const d = ok(parseDeck(fx('nested.json')));
    expect(d.version).toBe(1);
    expect(d.meta).toMatchObject({ title: 'Nested', theme: 'light', aspect: '16:9', lang: 'en' });
    expect(d.slides).toHaveLength(2);
    expect(d.slides[0]!.children).toHaveLength(2);
    expect(d.slides[0]!.layout).toBe('default');
  });

  it('parses a valid Markdown deck into the internal model', () => {
    const d = ok(parseDeck(fx('equivalent.md'), { format: 'md' }));
    expect(d.slides).toHaveLength(4);
    expect(d.slides[0]!.layout).toBe('title');
  });

  it('equivalent JSON and Markdown fixtures produce identical models', () => {
    const a = ok(parseDeck(fx('equivalent.json')));
    const b = ok(parseDeck(fx('equivalent.md'), { filename: 'deck.md' }));
    expect(JSON.parse(JSON.stringify(b))).toEqual(JSON.parse(JSON.stringify(a)));
  });

  it('maps YAML frontmatter to meta and features', () => {
    const d = ok(parseDeck(fx('equivalent.md'), { format: 'md' }));
    expect(d.meta).toMatchObject({ title: 'Equivalence', author: 'GraceSoft', theme: 'dark' });
    expect(d.features.counter.format).toBe('h.v/total');
    expect(d.features.progress.hideOnFirst).toBe(true);
  });

  it('--- separators create slides; separators inside code fences do not', () => {
    const d = ok(parseDeck(fx('equivalent.md'), { format: 'md' }));
    const code = d.slides[1]!.blocks.find((b) => b.type === 'code');
    expect(code && code.type === 'code' && code.code).toContain('---');
    const md = '---\nversion: 1\n---\n# A\n---\n# B\n\n~~~\n---\n~~~\n---\n# C';
    expect(ok(parseDeck(md, { format: 'md' })).slides).toHaveLength(3);
  });

  it('Note: lines become notes and are removed from slide content', () => {
    const d = ok(parseDeck(fx('equivalent.md'), { format: 'md' }));
    expect(d.slides[0]!.notes).toBe('Welcome everyone.\nKeep it short.');
    expect(JSON.stringify(d.slides[0]!.blocks)).not.toContain('Welcome');
  });

  it('empty deck produces a clear error', () => {
    expect(errs(parseDeck(''))).toEqual(['deck is empty']);
    expect(errs(parseDeck('{}'))).toEqual(['deck is empty']);
    expect(errs(parseDeck('---\nversion: 1\n---\n', { format: 'md' }))).toEqual([
      'deck has no slides',
    ]);
    expect(errs(parseDeck(JSON.stringify({ version: 1, slides: [] })))).toEqual([
      'slides: deck has no slides',
    ]);
  });

  it('keeps UTF-8 content intact (CJK, emoji, right-to-left)', () => {
    const text = '你好，世界 🎉 مرحبا بالعالم';
    const d = ok(
      parseDeck(
        deck([{ blocks: [{ type: 'text', text }] }], { meta: { title: '講演', lang: 'zh-Hant' } }),
      ),
    );
    expect(d.slides[0]!.blocks[0]).toMatchObject({ text });
    expect(d.meta.title).toBe('講演');
    const md = ok(parseDeck(`---\nversion: 1\n---\n# ${text}`, { format: 'md' }));
    expect(md.slides[0]!.title).toBe(text);
  });

  it('reports invalid JSON with a line and column', () => {
    const e = errs(parseDeck('{\n  "version": 1,\n  oops\n}'));
    expect(e[0]).toMatch(/^line 3, column \d+: invalid JSON/);
  });

  it('defaults the deck title from the first slide', () => {
    const d = ok(
      parseDeck(
        JSON.stringify({
          version: 1,
          slides: [{ blocks: [{ type: 'heading', text: 'Hi *there*' }] }],
        }),
      ),
    );
    expect(d.meta.title).toBe('Hi there');
  });
});

describe('validation', () => {
  it('rejects a missing version', () => {
    expect(errs(parseDeck(JSON.stringify({ slides: [{}] })))[0]).toMatch(
      /missing required "version"/,
    );
  });

  it('rejects an unsupported version with an upgrade hint', () => {
    const e = errs(parseDeck(JSON.stringify({ version: 2, slides: [{}] })));
    expect(e[0]).toMatch(/unsupported deck version 2/);
    expect(e[0]).toMatch(/Upgrade @gracesoft\/lectern/);
  });

  it('rejects nesting deeper than 2 levels, with the slide path', () => {
    const e = errs(parseDeck(deck([{}, { children: [{}, { children: [{}] }] }])));
    expect(e[0]).toMatch(/^slide 2\.2, children: nesting deeper than 2 levels/);
  });

  it('rejects unknown block types with slide path and suggestion', () => {
    const e = errs(
      parseDeck(deck([{}, {}, { children: [{}, { blocks: [{ type: 'colums', columns: [] }] }] }])),
    );
    expect(e).toContain(
      'slide 3.2, block 1: unknown block type "colums" (did you mean "columns"?)',
    );
  });

  it('rejects nested columns and blocks without a type', () => {
    const e = errs(
      parseDeck(
        deck([
          {
            blocks: [
              { type: 'columns', columns: [[{ type: 'columns', columns: [] }], [{ text: 'x' }]] },
            ],
          },
        ]),
      ),
    );
    expect(e).toContain(
      'slide 1, block 1, column 1, block 1: columns cannot be nested inside columns',
    );
    expect(e.some((m) => m.includes('column 2, block 1: block is missing "type"'))).toBe(true);
  });

  it('warns rather than fails on unknown top-level keys', () => {
    const res = parseDeck(deck([{ tittle: 'x' }], { theme: 'dark' }));
    expect(res.ok).toBe(true);
    const w = res.warnings.map((x) => `${x.where}: ${x.message}`);
    expect(w).toContain(': unknown key "theme" is ignored');
    expect(w).toContain('slide 1: unknown key "tittle" is ignored (did you mean "title"?)');
  });

  it('rejects invalid features values', () => {
    const e = errs(parseDeck(deck([{}], { features: { counter: { format: 'h-of-n' } } })));
    expect(e.join('\n')).toMatch(/features\.counter/);
  });

  it('accepts boolean feature shorthands', () => {
    const d = ok(parseDeck(deck([{}], { features: { progress: false, timing: true } })));
    expect(d.features.progress).toEqual({ enabled: false, hideOnFirst: false });
    expect(d.features.timing.enabled).toBe(true);
  });

  it('exported JSON Schema matches the Zod schema (snapshot)', () => {
    expect(deckJsonSchema()).toMatchSnapshot();
  });

  it('applies project defaults beneath deck values (config cascade)', () => {
    const r = validateDeck(
      { version: 1, meta: { aspect: '4:3' }, slides: [{}] },
      { meta: { theme: 'dark', aspect: '16:10' }, features: { counter: { format: 'h.v' } } },
    );
    expect(r.ok && r.deck.meta).toMatchObject({ theme: 'dark', aspect: '4:3' });
    expect(r.ok && r.deck.features.counter.format).toBe('h.v');
  });
});

describe('navigation order', () => {
  it('returns 1 → 1.1 → 1.2 → 2 for nested decks', () => {
    const d = ok(parseDeck(fx('nested.json')));
    expect(navOrder(d.slides).map((e) => e.label)).toEqual(['1', '1.1', '1.2', '2']);
  });

  it('resolves decks with no children linearly', () => {
    const d = ok(parseDeck(fx('equivalent.json')));
    expect(navOrder(d.slides).map((e) => `${e.h}/${e.v}`)).toEqual(['1/0', '2/0', '3/0', '4/0']);
  });
});
