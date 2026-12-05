import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { DeckDefaults } from '@gracesoft/lectern/model';

export interface DeckSettings {
  /** Encrypt this deck at build time (passphrase from env or prompt — never from files). */
  encrypt?: boolean;
  /** Environment variable that holds this deck's passphrase. Default `LECTERN_PASSPHRASE_<SLUG>` then `LECTERN_PASSPHRASE`. */
  passphraseEnv?: string;
  /** Remove speaker notes from the output (audience build). */
  stripNotes?: boolean;
}

export interface LecternConfig {
  /** Project title for the generated index page. */
  title?: string;
  /** Where decks live (`<decksDir>/<slug>/deck.json|deck.md`). Default `decks`. */
  decksDir?: string;
  /** Output directory. Default `dist`. */
  outDir?: string;
  /** Generate `dist/index.html` listing every deck. Default true when there is more than one deck. */
  index?: boolean;
  /** Add a strict Content-Security-Policy `<meta>` to built pages. Default true. */
  csp?: boolean;
  /** Project-level defaults (cascade: project → deck meta → slide). */
  meta?: DeckDefaults['meta'];
  features?: DeckDefaults['features'];
  /** Per-deck build settings keyed by slug. */
  decks?: Record<string, DeckSettings>;
}

export function defineConfig(config: LecternConfig): LecternConfig {
  return config;
}

export const CONFIG_FILES = [
  'lectern.config.ts',
  'lectern.config.mts',
  'lectern.config.js',
  'lectern.config.mjs',
  'lectern.config.json',
];

export interface LoadedConfig {
  root: string;
  file: string | null;
  config: Required<Pick<LecternConfig, 'decksDir' | 'outDir' | 'csp'>> & LecternConfig;
}

/** Walk up from `cwd` to the nearest directory with a Lectern config (or a `decks/` folder). */
export function findRoot(cwd: string): string {
  let dir = resolve(cwd);
  for (;;) {
    if (CONFIG_FILES.some((f) => existsSync(join(dir, f)))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return resolve(cwd);
    dir = parent;
  }
}

export async function loadConfig(cwd: string): Promise<LoadedConfig> {
  const root = findRoot(cwd);
  const file = CONFIG_FILES.map((f) => join(root, f)).find((f) => existsSync(f)) ?? null;
  let raw: LecternConfig = {};
  if (file?.endsWith('.json')) {
    raw = JSON.parse(readFileSync(file, 'utf8')) as LecternConfig;
  } else if (file) {
    const { createJiti } = await import('jiti');
    const jiti = createJiti(pathToFileURL(file).href, { moduleCache: false, fsCache: false });
    const mod = (await jiti.import(file)) as { default?: LecternConfig } & LecternConfig;
    raw = mod.default ?? mod;
  }
  return {
    root,
    file,
    config: { decksDir: 'decks', outDir: 'dist', csp: true, ...raw },
  };
}
