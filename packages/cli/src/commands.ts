import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkContrast,
  deckToMarkdown,
  lintThemeCss,
  markdownToDeckInput,
  parseDeck,
  readTokens,
  type DeckInput,
  type Diagnostic,
} from '@gracesoft/lectern/model';
import type { LoadedConfig } from './config.js';
import { checkDeck, discoverDecks, SLUG } from './project.js';
import { scanForSecrets } from './secrets.js';
import type { Logger } from './log.js';

export const SCHEMA_REF = '../../node_modules/@gracesoft/lectern/dist/schema.json';

const fmt = (slug: string, d: Diagnostic) =>
  `${slug}: ${d.where ? `${d.where}: ` : ''}${d.message}`;

// ----------------------------------------------------------------- validate

export interface ValidateResult {
  errors: number;
  warnings: number;
}

/** Schema, style-path rules, missing files, remote URLs, theme lint/contrast and secrets. */
export function validate(project: LoadedConfig, log: Logger, only?: string): ValidateResult {
  let errors = 0;
  let warnings = 0;
  const report = (slug: string, d: Diagnostic) => {
    if (d.level === 'error') {
      errors++;
      log.error(fmt(slug, d));
    } else {
      warnings++;
      log.warn(fmt(slug, d));
    }
  };
  if (project.file) {
    for (const d of scanForSecrets(project.file, basename(project.file))) report('config', d);
  }
  const decks = discoverDecks(project).filter((d) => !only || d.slug === only);
  if (!decks.length) {
    log.error(only ? `No deck named "${only}"` : 'No decks found');
    return { errors: errors + 1, warnings };
  }
  for (const src of decks) {
    const c = checkDeck(project, src);
    for (const d of [...c.errors, ...c.warnings]) report(src.slug, d);
    for (const d of scanForSecrets(
      src.file,
      `${project.config.decksDir}/${src.slug}/${basename(src.file)}`,
    )) {
      report(src.slug, d);
    }
    if (c.themeFile) {
      const css = readFileSync(c.themeFile, 'utf8');
      for (const i of [...lintThemeCss(css), ...checkContrast(readTokens(css))]) {
        report(src.slug, {
          level: i.level,
          where: `${c.deck!.meta.theme}:${i.line}`,
          message: i.message,
        });
      }
    }
    if (!c.errors.length) log.info(`✓ ${src.slug}`);
  }
  log.info(
    `${decks.length} deck${decks.length === 1 ? '' : 's'} checked: ${errors} error(s), ${warnings} warning(s)`,
  );
  return { errors, warnings };
}

// ----------------------------------------------------------------- new deck

export function templatesDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  for (const p of [resolve(here, '../templates'), resolve(here, '../../../templates')]) {
    if (existsSync(join(p, 'blank', 'deck.json'))) return p;
  }
  return resolve(here, '../templates');
}

export function listTemplates(dir = templatesDir()): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => existsSync(join(dir, n, 'deck.json')))
    .sort();
}

export function slugify(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Load a template deck (data only) and retitle it. */
export function templateDeck(template: string, title: string, dir = templatesDir()): DeckInput {
  const file = join(dir, template, 'deck.json');
  if (!existsSync(file)) {
    throw new Error(
      `unknown template "${template}" (available: ${listTemplates(dir).join(', ') || 'none'})`,
    );
  }
  const input = JSON.parse(readFileSync(file, 'utf8')) as DeckInput & { $schema?: string };
  delete input.$schema;
  return { ...input, meta: { ...input.meta, title } };
}

export function writeDeckFile(
  dir: string,
  input: DeckInput,
  format: 'json' | 'md',
  schemaRef = SCHEMA_REF,
): string {
  mkdirSync(dir, { recursive: true });
  if (format === 'md') {
    const file = join(dir, 'deck.md');
    writeFileSync(file, deckToMarkdown(input));
    return file;
  }
  const file = join(dir, 'deck.json');
  writeFileSync(file, JSON.stringify({ $schema: schemaRef, ...input }, null, 2) + '\n');
  return file;
}

export function newDeck(
  project: LoadedConfig,
  name: string,
  opts: { template?: string; format?: 'json' | 'md'; theme?: string },
  log: Logger,
): boolean {
  const slug = slugify(name);
  if (!slug || !SLUG.test(slug)) {
    log.error(`"${name}" is not a usable deck name`);
    return false;
  }
  const dir = resolve(project.root, project.config.decksDir, slug);
  if (existsSync(dir)) {
    log.error(`a deck named "${slug}" already exists (${dir})`);
    return false;
  }
  let input: DeckInput;
  try {
    input = templateDeck(opts.template ?? 'blank', name);
  } catch (e) {
    log.error((e as Error).message);
    return false;
  }
  if (opts.theme) input = { ...input, meta: { ...input.meta, theme: opts.theme } };
  const file = writeDeckFile(dir, input, opts.format ?? 'json');
  log.info(`created ${file}`);
  return true;
}

// ----------------------------------------------------------------- convert

/** One-way Markdown → JSON upgrade. */
export function convert(
  file: string,
  opts: { out?: string; force?: boolean },
  log: Logger,
): boolean {
  const src = resolve(file);
  if (!existsSync(src)) {
    log.error(`${file} not found`);
    return false;
  }
  const text = readFileSync(src, 'utf8');
  const md = markdownToDeckInput(text);
  if (!md.ok) {
    for (const e of md.errors) log.error(`${e.where}: ${e.message}`);
    return false;
  }
  const check = parseDeck(text, { format: 'md' });
  if (!check.ok) {
    for (const e of check.errors) log.error(`${e.where ? `${e.where}: ` : ''}${e.message}`);
    return false;
  }
  const out = resolve(opts.out ?? join(dirname(src), 'deck.json'));
  if (existsSync(out) && !opts.force) {
    log.error(`${out} already exists (use --force to overwrite)`);
    return false;
  }
  writeFileSync(out, JSON.stringify({ $schema: SCHEMA_REF, ...md.value }, null, 2) + '\n');
  log.info(`wrote ${out}`);
  if (basename(src) === 'deck.md' && dirname(out) === dirname(src)) {
    log.info('deck.json now takes precedence over deck.md; you can delete deck.md');
  }
  return true;
}
