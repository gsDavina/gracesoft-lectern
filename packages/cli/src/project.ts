import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, join, normalize, relative, resolve, sep } from 'node:path';
import {
  checkStylePath,
  parseDeck,
  type Deck,
  type DeckResult,
  type Diagnostic,
} from '@gracesoft/lectern/model';
import type { LoadedConfig } from './config.js';

export interface DeckSource {
  slug: string;
  dir: string;
  file: string;
  format: 'json' | 'md';
}

export const SLUG = /^[a-z0-9][a-z0-9-]*$/;

/** Every deck in the project: `<decksDir>/<slug>/deck.json` or `deck.md`. */
export function discoverDecks(project: LoadedConfig): DeckSource[] {
  const base = resolve(project.root, project.config.decksDir);
  if (!existsSync(base)) return [];
  const out: DeckSource[] = [];
  for (const slug of readdirSync(base).sort()) {
    const dir = join(base, slug);
    if (!statSync(dir).isDirectory()) continue;
    for (const [name, format] of [
      ['deck.json', 'json'],
      ['deck.md', 'md'],
    ] as const) {
      const file = join(dir, name);
      if (existsSync(file)) {
        out.push({ slug, dir, file, format });
        break;
      }
    }
  }
  return out;
}

export function loadDeck(project: LoadedConfig, src: DeckSource): DeckResult {
  const text = readFileSync(src.file, 'utf8');
  return parseDeck(text, {
    format: src.format,
    defaults: { meta: project.config.meta, features: project.config.features },
  });
}

/** True if `child` is inside `parent` (or equal). */
export function isInside(parent: string, child: string): boolean {
  const rel = relative(resolve(parent), resolve(child));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

/**
 * Resolve a deck-relative path (theme or asset) the way the build lays files out:
 * deck-local files win over shared project files. Paths may not leave the project.
 */
export function resolveDeckPath(
  project: LoadedConfig,
  src: DeckSource,
  path: string,
): { ok: true; file: string | null; rel: string } | { ok: false; reason: string } {
  const clean = path.split(/[?#]/)[0]!;
  if (clean.startsWith('/')) {
    const file = normalize(join(project.root, clean));
    if (!isInside(project.root, file))
      return { ok: false, reason: `"${path}" points outside the project` };
    return { ok: true, file: existsSync(file) ? file : null, rel: clean.slice(1) };
  }
  const rel = normalize(clean).split(sep).join('/');
  if (rel.startsWith('../') || rel === '..' || isAbsolute(clean)) {
    return {
      ok: false,
      reason: `"${path}" points outside the deck (path traversal is not allowed)`,
    };
  }
  for (const base of [src.dir, project.root]) {
    const file = resolve(base, rel);
    if (!isInside(project.root, file))
      return { ok: false, reason: `"${path}" points outside the project` };
    if (existsSync(file)) return { ok: true, file, rel };
  }
  return { ok: true, file: null, rel };
}

export interface CheckedDeck {
  src: DeckSource;
  deck: Deck | null;
  errors: Diagnostic[];
  warnings: Diagnostic[];
  themeFile: string | null;
}

/** Parse + project-level checks (theme path, traversal, missing files, remote URLs). */
export function checkDeck(project: LoadedConfig, src: DeckSource): CheckedDeck {
  const res = loadDeck(project, src);
  if (!res.ok)
    return { src, deck: null, errors: res.errors, warnings: res.warnings, themeFile: null };
  const errors: Diagnostic[] = [];
  const warnings: Diagnostic[] = [...res.warnings];
  const deck = res.deck;
  let themeFile: string | null = null;
  const theme = checkStylePath(deck.meta.theme);
  if (theme.ok && theme.kind === 'path') {
    const r = resolveDeckPath(project, src, theme.path);
    if (!r.ok) errors.push({ level: 'error', where: 'meta.theme', message: r.reason });
    else if (!r.file)
      errors.push({
        level: 'error',
        where: 'meta.theme',
        message: `theme file "${theme.path}" not found`,
      });
    else themeFile = r.file;
  }
  const visit = (blocks: Deck['slides'][number]['blocks'], where: string) => {
    blocks.forEach((b, i) => {
      const w = `${where}, block ${i + 1}`;
      if (b.type === 'columns') b.columns.forEach((col) => visit(col, w));
      if (b.type !== 'image') return;
      if (/^(https?:)?\/\//i.test(b.src)) {
        warnings.push({
          level: 'warning',
          where: w,
          message: `remote image "${b.src}" makes a third-party request at runtime and is blocked by the default CSP; download it into assets/`,
        });
        return;
      }
      const r = resolveDeckPath(project, src, b.src);
      if (!r.ok) errors.push({ level: 'error', where: w, message: r.reason });
      else if (!r.file)
        warnings.push({ level: 'warning', where: w, message: `image "${b.src}" not found` });
    });
  };
  deck.slides.forEach((s, i) => {
    visit(s.blocks, `slide ${i + 1}`);
    s.children.forEach((c, j) => visit(c.blocks, `slide ${i + 1}.${j + 1}`));
  });
  return { src, deck, errors, warnings, themeFile };
}
