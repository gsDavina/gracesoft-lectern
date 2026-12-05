/** Static checks for theme stylesheets (used by `lectern validate` and the build). */

export interface ThemeLintIssue {
  level: 'error' | 'warning';
  line: number;
  message: string;
}

function lineOf(css: string, index: number): number {
  return css.slice(0, index).split('\n').length;
}

function stripComments(css: string): string {
  // Keep offsets stable so reported line numbers stay correct.
  return css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
}

/**
 * Warns on remote `url()` / `@import` references (third-party requests break the
 * no-network-at-runtime promise and a strict CSP) and on attempts to restyle engine structure.
 */
export function lintThemeCss(source: string): ThemeLintIssue[] {
  const css = stripComments(source);
  const issues: ThemeLintIssue[] = [];
  const remote = /^\s*(?:https?:)?\/\//i;

  for (const m of css.matchAll(/url\(\s*(['"]?)([^'")]*)\1\s*\)/gi)) {
    const target = m[2] ?? '';
    if (/@import\s*$/i.test(css.slice(Math.max(0, (m.index ?? 0) - 12), m.index))) continue;
    if (remote.test(target)) {
      issues.push({
        level: 'warning',
        line: lineOf(css, m.index ?? 0),
        message: `remote url(${target}) will be blocked by a strict CSP and makes a third-party request; bundle the file locally`,
      });
    } else if (
      /^\s*(data|javascript):/i.test(target) &&
      !/^\s*data:(image\/(png|gif|webp|jpeg)|font\/)/i.test(target)
    ) {
      issues.push({
        level: 'warning',
        line: lineOf(css, m.index ?? 0),
        message: `url(${target.slice(0, 40)}…) uses a scheme that a strict CSP blocks`,
      });
    }
  }
  for (const m of css.matchAll(/@import\s+(?:url\()?\s*(['"]?)([^'")\s;]+)\1/gi)) {
    if (remote.test(m[2] ?? '')) {
      issues.push({
        level: 'warning',
        line: lineOf(css, m.index ?? 0),
        message: `remote @import ${m[2]} makes a third-party request; bundle the stylesheet locally`,
      });
    }
  }
  if (!/@layer\s+gs-theme\b/.test(css)) {
    issues.push({
      level: 'warning',
      line: 1,
      message: 'theme rules should live in `@layer gs-theme { … }` (unlayered CSS is unsupported)',
    });
  }
  for (const m of css.matchAll(/\.gs-(canvas|viewport|page)\b[^{]*\{/g)) {
    issues.push({
      level: 'warning',
      line: lineOf(css, m.index ?? 0),
      message: `.gs-${m[1]} is engine structure; themes cannot change it (use tokens and slot hooks instead)`,
    });
  }
  return issues;
}

/** Extract `--gs-*` custom property values declared in a stylesheet (last wins). */
export function readTokens(css: string, selector?: RegExp): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rule of stripComments(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (selector && !selector.test(rule[1]!.trim())) continue;
    for (const m of rule[2]!.matchAll(/(--gs-[\w-]+)\s*:\s*([^;}]+)/g)) out[m[1]!] = m[2]!.trim();
  }
  return out;
}

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1]!;
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

function luminance([r, g, b]: [number, number, number]): number {
  const f = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** WCAG 2 contrast ratio between two hex colours, or null if either isn't a hex colour. */
export function contrastRatio(a: string, b: string): number | null {
  const ra = hexToRgb(a);
  const rb = hexToRgb(b);
  if (!ra || !rb) return null;
  const [l1, l2] = [luminance(ra), luminance(rb)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Text/background token pairs that must meet WCAG AA (4.5:1). */
export const CONTRAST_PAIRS: Array<[fg: string, bg: string]> = [
  ['--gs-color-fg', '--gs-color-bg'],
  ['--gs-color-muted', '--gs-color-bg'],
  ['--gs-color-chrome', '--gs-color-bg'],
  ['--gs-color-link', '--gs-color-bg'],
  ['--gs-color-accent', '--gs-color-bg'],
  ['--gs-color-accent-fg', '--gs-color-accent'],
  ['--gs-color-code-fg', '--gs-color-code-bg'],
  ['--gs-color-fg', '--gs-color-surface'],
];

export function checkContrast(tokens: Record<string, string>, min = 4.5): ThemeLintIssue[] {
  const issues: ThemeLintIssue[] = [];
  for (const [fg, bg] of CONTRAST_PAIRS) {
    if (!tokens[fg] || !tokens[bg]) continue;
    const r = contrastRatio(tokens[fg]!, tokens[bg]!);
    if (r !== null && r < min) {
      issues.push({
        level: 'warning',
        line: 1,
        message: `${fg} on ${bg} has contrast ${r.toFixed(2)}:1 (WCAG AA needs ${min}:1)`,
      });
    }
  }
  return issues;
}
