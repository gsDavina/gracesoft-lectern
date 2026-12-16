/** Docs stay true: every code sample parses, every command exists, every link resolves, the docs site builds. */
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lintThemeCss, parseDeck } from '../packages/core/src/model.js';
import { HELP, main as lectern } from '../packages/cli/src/index.js';
import { parseFlags } from '../packages/create-lectern/src/index.js';

const root = resolve(import.meta.dirname, '..');
const docFiles = [
  'README.md',
  'CONTRIBUTING.md',
  'SECURITY.md',
  ...readdirSync(join(root, 'docs'))
    .filter((f) => f.endsWith('.md'))
    .map((f) => `docs/${f}`),
  ...['core', 'cli', 'create-lectern'].map((p) => `packages/${p}/README.md`),
];

interface Sample {
  file: string;
  lang: string;
  code: string;
}

function samples(): Sample[] {
  const out: Sample[] = [];
  for (const file of docFiles) {
    const text = readFileSync(join(root, file), 'utf8').replace(/\r\n/g, '\n');
    for (const m of text.matchAll(/^```(\w*)\n([\s\S]*?)^```$/gm)) {
      out.push({ file, lang: m[1]!, code: m[2]! });
    }
  }
  return out;
}
const all = samples();
const byLang = (...langs: string[]) => all.filter((s) => langs.includes(s.lang));
const label = (s: Sample) => `${s.file}: ${s.code.split('\n')[0]!.slice(0, 50)}`;

beforeEach(() => {
  for (const k of ['log', 'warn', 'error'] as const)
    vi.spyOn(console, k).mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('code samples', () => {
  it('finds samples to check', () => {
    expect(all.length).toBeGreaterThan(20);
  });

  it.each(
    byLang('json')
      .filter((s) => s.code.includes('"version"'))
      .map((s) => [label(s), s]),
  )('complete JSON decks validate: %s', (_l, s) => {
    const res = parseDeck(s.code, { format: 'json' });
    expect(res.ok ? [] : res.errors).toEqual([]);
  });

  it.each(byLang('json').map((s) => [label(s), s]))('JSON samples are valid JSON: %s', (_l, s) => {
    expect(() => JSON.parse(s.code)).not.toThrow();
  });

  it.each(byLang('md').map((s) => [label(s), s]))('Markdown decks validate: %s', (_l, s) => {
    const res = parseDeck(s.code, { format: 'md' });
    expect(res.ok ? [] : res.errors).toEqual([]);
  });

  it.each(byLang('css').map((s) => [label(s), s]))('CSS samples lint clean: %s', (_l, s) => {
    expect(lintThemeCss(s.code).filter((i) => i.level === 'error')).toEqual([]);
  });

  it.each(byLang('ts').map((s) => [label(s), s]))('TypeScript samples compile: %s', (_l, s) => {
    const r = ts.transpileModule(s.code, {
      reportDiagnostics: true,
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    expect(r.diagnostics?.map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'))).toEqual(
      [],
    );
  });

  it.each(byLang('sh').map((s) => [label(s), s]))(
    'shell samples use real commands and flags: %s',
    (_l, s) => {
      for (const raw of s.code.split('\n')) {
        const line = raw
          .replace(/#.*$/, '')
          .replace(/^\S+=\S+\s+/, '')
          .trim();
        const words = line.split(/\s+/);
        // `lectern` as the command run (`lectern …`, `npx lectern …`), not an argument such as a clone dir.
        const at = words.findIndex(
          (w, i) => w === 'lectern' && (i === 0 || ['npx', 'exec'].includes(words[i - 1]!)),
        );
        if (at >= 0) {
          const cmd = words[at + 1]!;
          expect(['dev', 'build', 'new', 'validate', 'convert', 'help']).toContain(cmd);
          for (const flag of words.filter((w) => w.startsWith('--'))) {
            expect(HELP, `${flag} in "${line}"`).toContain(flag);
          }
        }
        const create = /create lectern(?:@\S+)?\s*(.*)$/.exec(line);
        if (create) {
          const args = create[1]!.split(/\s+/).filter((a) => a && a !== '--' && a !== '\\');
          expect(() => parseFlags(args), line).not.toThrow();
        }
      }
    },
  );
});

describe('links', () => {
  it.each(docFiles)('relative links in %s resolve', (file) => {
    const text = readFileSync(join(root, file), 'utf8').replace(/^```[\s\S]*?^```$/gm, '');
    const missing: string[] = [];
    for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      const href = m[1]!.split('#')[0]!;
      if (!href || /^[a-z]+:/i.test(href)) continue;
      if (!existsSync(resolve(root, dirname(file), href))) missing.push(href);
    }
    expect(missing).toEqual([]);
  });
});

describe('docs site (built with Lectern)', () => {
  const site = join(root, 'docs/site');
  it('validates with no errors or warnings', async () => {
    expect(await lectern(['validate'], site)).toBe(0);
  });
  it('builds every deck', async () => {
    const out = mkdtempSync(join(tmpdir(), 'lectern-docs-'));
    expect(await lectern(['build', '--out', out], site)).toBe(0);
    for (const d of readdirSync(join(site, 'decks'))) {
      expect(existsSync(join(out, d, 'index.html')), d).toBe(true);
    }
    expect(existsSync(join(out, 'index.html'))).toBe(true);
  });
});
