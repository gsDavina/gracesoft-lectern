import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { compile } from 'tailwindcss';
import { describe, expect, it } from 'vitest';
import {
  checkContrast,
  contrastRatio,
  lintThemeCss,
  readTokens,
  BUILTIN_THEMES,
} from '../src/model';

const root = resolve(__dirname, '../../..');
const engine = readFileSync(resolve(__dirname, '../src/styles/engine.css'), 'utf8');
const themeFile = (n: string) => readFileSync(resolve(root, 'themes', `${n}.css`), 'utf8');

describe('built-in themes', () => {
  it('ships exactly the built-in theme names', () => {
    const files = readdirSync(resolve(root, 'themes')).filter((f) => f.endsWith('.css'));
    expect(files.map((f) => f.replace('.css', '')).sort()).toEqual([...BUILTIN_THEMES].sort());
  });

  const rootRule = /^\.gs-deck(\[data-gs-theme='\w+'\])?$/;
  it.each(BUILTIN_THEMES)('%s meets WCAG AA contrast for text tokens', (name) => {
    const tokens = { ...readTokens(engine, rootRule), ...readTokens(themeFile(name), rootRule) };
    expect(checkContrast(tokens)).toEqual([]);
  });

  it('gracesoft title/section slot colours meet WCAG AA on the accent background', () => {
    const base = readTokens(themeFile('gracesoft'), rootRule);
    const slot = readTokens(themeFile('gracesoft'), /data-gs-slide-layout='title'/);
    for (const fg of [
      base['--gs-color-accent-fg']!,
      slot['--gs-color-link']!,
      slot['--gs-color-muted']!,
    ]) {
      expect(contrastRatio(fg, base['--gs-color-accent']!)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(BUILTIN_THEMES)('%s lints clean and stays in @layer gs-theme', (name) => {
    expect(lintThemeCss(themeFile(name))).toEqual([]);
  });

  it('engine defaults meet WCAG AA', () => {
    expect(checkContrast(readTokens(engine, /^\.gs-deck$/))).toEqual([]);
  });

  it('computes contrast ratios', () => {
    expect(contrastRatio('#000', '#fff')).toBeCloseTo(21, 0);
    expect(contrastRatio('#777', '#777')).toBeCloseTo(1, 5);
    expect(contrastRatio('red', '#fff')).toBeNull();
  });
});

describe('theme linting', () => {
  it('warns on remote url() references', () => {
    const issues = lintThemeCss(`@layer gs-theme {
  .gs-deck { background: url("https://cdn.example/bg.png"); }
  .gs-deck { background-image: url(//cdn.example/x.png); }
  .gs-deck { background-image: url(./local.png); }
}
@import url("https://fonts.example/css");`);
    expect(
      issues.map((i) => `${i.line}: ${i.message.split(' ')[0]} ${i.message.split(' ')[1]}`),
    ).toEqual([
      '2: remote url(https://cdn.example/bg.png)',
      '3: remote url(//cdn.example/x.png)',
      '6: remote @import',
    ]);
  });

  it('ignores commented-out urls', () => {
    expect(lintThemeCss('@layer gs-theme { /* url(https://x.y/z) */ }')).toEqual([]);
  });

  it('flags unlayered themes and engine structure selectors', () => {
    const issues = lintThemeCss('.gs-canvas { width: 100px }');
    expect(issues.map((i) => i.message)).toEqual([
      expect.stringContaining('@layer gs-theme'),
      expect.stringContaining('.gs-canvas is engine structure'),
    ]);
  });

  it('flags low-contrast custom tokens', () => {
    const issues = checkContrast({ '--gs-color-fg': '#999999', '--gs-color-bg': '#aaaaaa' });
    expect(issues[0]!.message).toMatch(/--gs-color-fg on --gs-color-bg has contrast 1\.\d+:1/);
  });
});

describe('Tailwind 4 token contract', () => {
  it('maps --gs-* tokens to Tailwind utilities via @theme', async () => {
    const tw = readFileSync(resolve(__dirname, '../src/styles/tailwind.css'), 'utf8');
    const compiler = await compile(`${tw}\n@tailwind utilities;`);
    const css = compiler.build([
      'bg-gs-bg',
      'text-gs-accent',
      'font-gs-heading',
      'rounded-gs-md',
      'p-gs-slide',
    ]);
    expect(css).toContain('background-color: var(--gs-color-bg)');
    expect(css).toContain('color: var(--gs-color-accent)');
    expect(css).toContain('font-family: var(--gs-font-heading)');
    expect(css).toContain('border-radius: var(--gs-radius-md)');
    expect(css).toContain('padding: var(--gs-slide-padding)');
  });

  it('exposes every engine colour, font and radius token', () => {
    const tw = readFileSync(resolve(__dirname, '../src/styles/tailwind.css'), 'utf8');
    const engineTokens = Object.keys(readTokens(engine)).filter((t) =>
      /^--gs-(color|font-(heading|body|mono)$|radius)/.test(t),
    );
    for (const t of engineTokens) expect(tw, t).toContain(`var(${t})`);
  });
});
