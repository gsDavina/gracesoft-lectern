import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, resolve } from 'node:path';
import type { Deck, Diagnostic } from '@gracesoft/lectern/model';
import { encryptJson } from '@gracesoft/lectern/crypto';
import type { LoadedConfig } from './config.js';
import { FAVICON_SVG, INDEX_CSS, PAGE_CSS, deckPage, indexPage, type IndexEntry } from './html.js';
import { checkDeck, discoverDecks, resolveDeckPath, type DeckSource } from './project.js';
import { scanForSecrets } from './secrets.js';
import { getPassphrase } from './passphrase.js';
import type { Logger } from './log.js';

export interface BuildOptions {
  /** Build only this deck slug. */
  deck?: string;
  outDir?: string;
  /** Override per-deck settings for this run. */
  stripNotes?: boolean;
  encrypt?: boolean;
  /** Generate the index page (default: config.index, else when >1 deck). */
  index?: boolean;
  /** Extra scripts injected into each page (dev reload client). */
  scripts?: string[];
  /** Disable the CSP meta tag (dev server sends a header instead). */
  csp?: boolean;
  /** Passphrase source; defaults to env vars, then an interactive prompt. */
  passphrase?: (slug: string, envNames: string[]) => Promise<string>;
}

export interface DeckBuildResult {
  slug: string;
  out: string;
  ok: boolean;
  errors: Diagnostic[];
  warnings: Diagnostic[];
  encrypted: boolean;
  strippedNotes: boolean;
}

export interface BuildResult {
  ok: boolean;
  outDir: string;
  decks: DeckBuildResult[];
}

export function coreDist(): string {
  const require = createRequire(import.meta.url);
  return join(dirname(require.resolve('@gracesoft/lectern/package.json')), 'dist');
}

const IMAGE_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
};

/** Writes the Lectern icon unless the deck folder already supplied its own `favicon.svg`. */
function writeFavicon(dir: string): void {
  const file = join(dir, 'favicon.svg');
  if (!existsSync(file)) writeFileSync(file, FAVICON_SVG);
}

function copyDir(from: string, to: string, skip: (name: string) => boolean = () => false): void {
  if (!existsSync(from)) return;
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) {
    if (skip(name)) continue;
    const s = join(from, name);
    const d = join(to, name);
    if (statSync(s).isDirectory()) copyDir(s, d);
    else cpSync(s, d);
  }
}

export function stripNotes(deck: Deck): Deck {
  const strip = (s: Deck['slides'][number]): Deck['slides'][number] => {
    const { notes: _notes, ...rest } = s;
    return { ...rest, children: s.children.map(strip) };
  };
  return {
    ...deck,
    features: { ...deck.features, print: { ...deck.features.print, notes: 'none' } },
    slides: deck.slides.map(strip),
  };
}

/** Embed local images referenced by slides (encrypted builds don't ship readable asset files). */
function embedImages(
  project: LoadedConfig,
  src: DeckSource,
  deck: Deck,
): Record<string, { type: string; data: string }> {
  const out: Record<string, { type: string; data: string }> = {};
  const visit = (blocks: Deck['slides'][number]['blocks']) => {
    for (const b of blocks) {
      if (b.type === 'columns') b.columns.forEach(visit);
      if (b.type !== 'image' || /^(https?:)?\/\//i.test(b.src) || out[b.src]) continue;
      const r = resolveDeckPath(project, src, b.src);
      if (!r.ok || !r.file) continue;
      out[b.src] = {
        type: IMAGE_TYPES[extname(r.file).toLowerCase()] ?? 'application/octet-stream',
        data: readFileSync(r.file).toString('base64'),
      };
    }
  };
  deck.slides.forEach((s) => {
    visit(s.blocks);
    s.children.forEach((c) => visit(c.blocks));
  });
  return out;
}

export async function build(
  project: LoadedConfig,
  opts: BuildOptions,
  log: Logger,
): Promise<BuildResult> {
  const outDir = resolve(project.root, opts.outDir ?? project.config.outDir);
  const all = discoverDecks(project);
  const sources = opts.deck ? all.filter((d) => d.slug === opts.deck) : all;
  if (opts.deck && !sources.length) {
    log.error(
      `No deck named "${opts.deck}" in ${project.config.decksDir}/ (available: ${all.map((d) => d.slug).join(', ') || 'none'})`,
    );
    return { ok: false, outDir, decks: [] };
  }
  if (!sources.length) {
    log.error(`No decks found. Create one with: lectern new deck <name>`);
    return { ok: false, outDir, decks: [] };
  }
  if (!opts.deck && existsSync(outDir) && resolve(outDir) !== resolve(project.root)) {
    rmSync(outDir, { recursive: true, force: true });
  }
  mkdirSync(outDir, { recursive: true });
  const core = coreDist();
  const results: DeckBuildResult[] = [];
  const index: IndexEntry[] = [];

  for (const src of sources) {
    const checked = checkDeck(project, src);
    const errors = [...checked.errors];
    const warnings = [...checked.warnings];
    const settings = project.config.decks?.[src.slug] ?? {};
    const encrypt = opts.encrypt ?? settings.encrypt ?? false;
    const strip = opts.stripNotes ?? settings.stripNotes ?? false;
    const out = join(outDir, src.slug);
    const result: DeckBuildResult = {
      slug: src.slug,
      out,
      ok: false,
      errors,
      warnings,
      encrypted: encrypt,
      strippedNotes: strip,
    };
    results.push(result);

    let passphrase = '';
    if (encrypt && !errors.length) {
      const envNames = [
        ...(settings.passphraseEnv ? [settings.passphraseEnv] : []),
        `LECTERN_PASSPHRASE_${src.slug.toUpperCase().replace(/-/g, '_')}`,
        'LECTERN_PASSPHRASE',
      ];
      try {
        passphrase = await (opts.passphrase ?? getPassphrase)(src.slug, envNames);
      } catch (e) {
        errors.push({ level: 'error', where: src.slug, message: (e as Error).message });
      }
    }
    const secretFiles: Array<[string, string]> = [
      [
        src.file,
        `${project.config.decksDir}/${src.slug}/${src.format === 'md' ? 'deck.md' : 'deck.json'}`,
      ],
    ];
    if (project.file) secretFiles.push([project.file, project.file.split(/[\\/]/).pop()!]);
    for (const [file, label] of secretFiles)
      errors.push(...scanForSecrets(file, label, passphrase ? [passphrase] : []));

    if (errors.length || !checked.deck) {
      for (const e of errors)
        log.error(`${src.slug}: ${e.where ? `${e.where}: ` : ''}${e.message}`);
      continue;
    }
    for (const w of warnings) log.warn(`${src.slug}: ${w.where ? `${w.where}: ` : ''}${w.message}`);

    let model = checked.deck;
    if (strip) model = stripNotes(model);

    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    const deckFile = (name: string) => name === 'deck.json' || name === 'deck.md';
    if (encrypt) {
      // Only styling is shipped as files; slide images travel inside the ciphertext.
      copyDir(join(project.root, 'themes'), join(out, 'themes'));
      copyDir(join(src.dir, 'themes'), join(out, 'themes'));
    } else {
      copyDir(join(project.root, 'assets'), join(out, 'assets'));
      copyDir(join(project.root, 'themes'), join(out, 'themes'));
      // Deck-local files take precedence over shared ones with the same name.
      copyDir(src.dir, out, deckFile);
    }
    if (checked.themeFile) {
      const r = resolveDeckPath(project, src, model.meta.theme);
      if (r.ok && r.file) {
        const dest = join(out, r.rel);
        mkdirSync(dirname(dest), { recursive: true });
        cpSync(r.file, dest);
      }
    }

    const payload = encrypt
      ? await encryptJson({ deck: model, assets: embedImages(project, src, model) }, passphrase)
      : model;
    writeFileSync(
      join(out, 'index.html'),
      deckPage({
        title: encrypt ? 'Protected deck' : model.meta.title,
        lang: model.meta.lang,
        payload,
        csp: opts.csp ?? project.config.csp,
        scripts: opts.scripts,
      }),
    );
    cpSync(join(core, 'lectern.iife.js'), join(out, 'lectern.js'));
    cpSync(join(core, 'lectern.css'), join(out, 'lectern.css'));
    writeFileSync(join(out, 'page.css'), PAGE_CSS);
    writeFavicon(out);
    result.ok = true;
    index.push({
      slug: src.slug,
      title: encrypt ? src.slug : model.meta.title,
      author: encrypt ? undefined : model.meta.author,
      slides: model.slides.length,
      protected: encrypt,
    });
    log.info(
      `built ${src.slug} → ${out}${encrypt ? ' (encrypted)' : ''}${strip ? ' (notes stripped)' : ''}`,
    );
  }

  const wantIndex = opts.index ?? project.config.index ?? all.length > 1;
  if (wantIndex && !opts.deck && index.length) {
    const title = project.config.title ?? 'Decks';
    writeFileSync(
      join(outDir, 'index.html'),
      indexPage(title, index, opts.csp ?? project.config.csp),
    );
    writeFileSync(join(outDir, 'index.css'), INDEX_CSS);
    writeFavicon(outDir);
  }
  return { ok: results.every((r) => r.ok), outDir, decks: results };
}
