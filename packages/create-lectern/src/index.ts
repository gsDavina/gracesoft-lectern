/**
 * create-lectern — scaffold a new GraceSoft Lectern project.
 *
 * Lectern isn't published to npm. Run this from a clone after `pnpm build` and `pnpm pack:local`:
 *
 *   node lectern/packages/create-lectern/bin/create-lectern.js my-talks
 *   node lectern/packages/create-lectern/bin/create-lectern.js my-talks --template workshop --yes
 *
 * The project depends on the clone's tarballs in `packs/` through `file:` paths.
 * Everything the prompts ask can be given as a flag, and both paths produce identical files.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  BUILTIN_THEMES,
  deckToMarkdown,
  FEATURE_KEYS,
  mergeFeatures,
  type DeckInput,
  type FeatureKey,
  type FeaturesInput,
} from '@gracesoft/lectern/model';
import {
  listTemplates,
  slugify,
  templateDeck,
  SCHEMA_REF,
  templatesDir,
} from '@gracesoft/lectern-cli';

export type PackageManager = 'npm' | 'pnpm' | 'yarn' | 'bun';
export type Format = 'json' | 'md';

export interface Answers {
  /** Project directory (relative to cwd or absolute). */
  dir: string;
  template: string;
  theme: string;
  format: Format;
  /** Toggles switched on (the rest off). Undefined keeps the template's own settings. */
  features?: FeatureKey[];
  install: boolean;
  git: boolean;
}

export const FEATURE_LABELS: Record<FeatureKey, string> = {
  progress: 'Progress bar',
  verticalIndicator: 'Vertical slide indicator',
  counter: 'Slide counter',
  timing: 'Timing estimate',
  sectionLabel: 'Section label',
};

/** Abstracts the interactive prompts so the flow can be tested without a TTY. */
export interface Prompter {
  text(opts: {
    message: string;
    placeholder?: string;
    initial?: string;
    validate?: (v: string) => string | undefined;
  }): Promise<string>;
  select<T extends string>(opts: {
    message: string;
    options: { value: T; label?: string; hint?: string }[];
    initial?: T;
  }): Promise<T>;
  multiselect<T extends string>(opts: {
    message: string;
    options: { value: T; label?: string }[];
    initial?: T[];
  }): Promise<T[]>;
  confirm(opts: { message: string; initial?: boolean }): Promise<boolean>;
  intro(msg: string): void;
  outro(msg: string): void;
  info(msg: string): void;
  warn(msg: string): void;
}

export class Cancelled extends Error {
  constructor() {
    super('Cancelled.');
    this.name = 'Cancelled';
  }
}

/** Side effects that tests replace. */
export interface Runner {
  /** Runs a command; returns its exit status (null when the command is missing). */
  run(cmd: string, args: string[], cwd: string, quiet?: boolean): number | null;
}

export const realRunner: Runner = {
  run(cmd, args, cwd, quiet) {
    const r = spawnSync(cmd, args, {
      cwd,
      stdio: quiet ? 'ignore' : 'inherit',
      shell: process.platform === 'win32' && cmd !== 'git',
    });
    if (r.error) return null;
    return r.status;
  },
};

// ------------------------------------------------------------------ helpers

export function detectPackageManager(
  userAgent = process.env.npm_config_user_agent ?? '',
): PackageManager {
  const name = userAgent.split('/')[0];
  if (name === 'pnpm' || name === 'yarn' || name === 'bun') return name;
  return 'npm';
}

export function runScript(pm: PackageManager, script: string): string {
  return pm === 'npm' ? `npm run ${script}` : `${pm} ${script}`;
}

function ownVersion(): string {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
    version: string;
  };
  return pkg.version;
}

/** Where `pnpm pack:local` writes the tarballs: `packs/` at the root of the clone. */
export function defaultPacksDir(): string {
  return fileURLToPath(new URL('../../../packs/', import.meta.url));
}

/** Absolute paths of the Lectern tarballs to depend on. */
export interface Packs {
  lectern: string;
  cli: string;
}

/** The tarballs for this version in `dir`, or undefined when either is missing. */
export function findPacks(dir: string, version = ownVersion()): Packs | undefined {
  const lectern = join(dir, `gracesoft-lectern-${version}.tgz`);
  const cli = join(dir, `gracesoft-lectern-cli-${version}.tgz`);
  return existsSync(lectern) && existsSync(cli) ? { lectern, cli } : undefined;
}

/** Names of files that would conflict (ignores `.git` and OS clutter). */
export function existingEntries(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((n) => !['.git', '.DS_Store', 'Thumbs.db'].includes(n));
}

function validateName(v: string): string | undefined {
  if (!v.trim()) return 'Please enter a name.';
  if (!slugify(basename(v.trim()))) return 'Use letters or numbers in the name.';
  return undefined;
}

// ------------------------------------------------------------------ files

const BS = String.fromCharCode(92);
const quote = (v: string) =>
  "'" +
  v
    .split(BS)
    .join(BS + BS)
    .split("'")
    .join(BS + "'") +
  "'";

/** The toggles a template switches on (after defaults). */
export function templateFeatures(template: string, dir = templatesDir()): FeatureKey[] {
  const merged = mergeFeatures(normaliseFeatures(templateDeck(template, 'x', dir).features));
  return FEATURE_KEYS.filter((k) => merged[k].enabled);
}

function normaliseFeatures(f: unknown): FeaturesInput {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries((f ?? {}) as Record<string, unknown>)) {
    out[k] = typeof v === 'boolean' ? { enabled: v } : v;
  }
  return out as FeaturesInput;
}

export interface GeneratedFile {
  path: string;
  content: string;
}

/**
 * Pure: the files a project consists of, given the answers.
 * With `packs`, the Lectern devDependencies are `file:` paths to those tarballs, relative to
 * `root` (default: `dir` resolved from the current directory). Without, they are semver ranges.
 */
export function projectFiles(
  a: Pick<Answers, 'dir' | 'template' | 'theme' | 'format' | 'features'>,
  opts: { version?: string; templates?: string; packs?: Packs; root?: string } = {},
): GeneratedFile[] {
  const tdir = opts.templates ?? templatesDir();
  const version = opts.version ?? ownVersion();
  const root = opts.root ?? resolve(a.dir);
  const dep = (tarball: string | undefined) =>
    tarball ? `file:${relative(root, tarball).split(BS).join('/')}` : `^${version}`;
  const name = slugify(basename(resolve(a.dir))) || 'lectern-project';
  const words = basename(resolve(a.dir)).replace(/[-_]+/g, ' ').trim();
  const title = words ? words[0]!.toUpperCase() + words.slice(1) : 'My deck';
  const deckSlug = 'main';

  // Deck: the template, retitled, with the chosen toggles applied.
  const input = templateDeck(a.template, title, tdir);
  const features = { ...(input.features ?? {}) } as Record<string, unknown>;
  for (const key of a.features ? FEATURE_KEYS : []) {
    const prev = features[key];
    const base = prev && typeof prev === 'object' ? prev : {};
    features[key] = { ...base, enabled: a.features!.includes(key) };
  }
  const deck: DeckInput = { ...input, features: features as DeckInput['features'] };
  const deckContent =
    a.format === 'md'
      ? deckToMarkdown(deck)
      : JSON.stringify({ $schema: SCHEMA_REF, ...deck }, null, 2) + String.fromCharCode(10);

  const pkg = {
    name,
    version: '0.0.0',
    private: true,
    type: 'module',
    scripts: { dev: 'lectern dev', build: 'lectern build', validate: 'lectern validate' },
    devDependencies: {
      '@gracesoft/lectern': dep(opts.packs?.lectern),
      '@gracesoft/lectern-cli': dep(opts.packs?.cli),
    },
  };

  const config = `import type { LecternConfig } from '@gracesoft/lectern-cli';

export default {
  title: ${quote(title)},
  meta: { theme: ${quote(a.theme)} },
} satisfies LecternConfig;
`;

  const gitignore = ['node_modules/', 'dist/', '.lectern/', '.env', '.env.*', ''].join('\n');

  const deckFile = `decks/${deckSlug}/deck.${a.format}`;
  const tokens = join(tdir, a.template, 'tokens.css');
  const hasTokens = existsSync(tokens);
  const readme = `# ${title}

Slides made with [GraceSoft Lectern](https://github.com/gsDavina/gracesoft-lectern).

| Command | |
|---|---|
| \`npm run dev\` | live preview at http://127.0.0.1:4321 |
| \`npm run build\` | static output in \`dist/\` (opens from disk or any static host) |
| \`npm run validate\` | check decks, themes and assets |

- Edit \`${deckFile}\`. Add more decks with \`npx lectern new deck <name>\`.
- Project settings live in \`lectern.config.ts\` (theme: \`${a.theme}\`).
${hasTokens ? `- \`themes/tokens.css\` holds optional tokens for this template. To use them, set \`"theme": "themes/tokens.css"\` in the deck's \`meta\`.\n` : ''}- Press \`O\` for the overview, \`P\` for presenter view, and print to PDF from the browser.
`;

  const files: GeneratedFile[] = [
    { path: 'package.json', content: JSON.stringify(pkg, null, 2) + '\n' },
    { path: 'lectern.config.ts', content: config },
    { path: '.gitignore', content: gitignore },
    { path: 'README.md', content: readme },
    { path: deckFile, content: deckContent },
  ];
  if (hasTokens) files.push({ path: 'themes/tokens.css', content: readFileSync(tokens, 'utf8') });
  return files;
}

function writeFiles(root: string, files: GeneratedFile[]): void {
  for (const f of files) {
    const target = join(root, f.path);
    mkdirSync(join(target, '..'), { recursive: true });
    writeFileSync(target, f.content);
  }
  mkdirSync(join(root, 'assets'), { recursive: true });
  writeFileSync(join(root, 'assets', '.gitkeep'), '');
}

// ------------------------------------------------------------------ flow

export interface Flags {
  dir?: string;
  template?: string;
  theme?: string;
  format?: Format;
  features?: FeatureKey[];
  install?: boolean;
  git?: boolean;
  /** Folder holding the Lectern tarballs (default: the clone's `packs/`). */
  packs?: string;
  yes: boolean;
  force: boolean;
}

export const HELP = `create-lectern — scaffold a GraceSoft Lectern project

Usage: create-lectern [dir] [options]

  --name <dir>            project directory (same as the positional argument)
  --template <name>       starter template (blank, conference-talk, workshop, ...)
  --theme <name|path>     light, dark, gracesoft or a path such as themes/brand.css
  --format json|md        deck file format (default json)
  --features <a,b,...>    toggles to switch on: ${FEATURE_KEYS.join(', ')} (or "none")
  --install / --no-install  install dependencies (default: ask; --yes means no)
  --git / --no-git        initialise a git repository with a first commit (default: ask; --yes means yes)
  --packs <dir>           folder with the Lectern tarballs (default: packs/ in this clone)
  -y, --yes               accept defaults for anything not given; never prompt
  --force                 write into a non-empty directory
  -h, --help              show this help

Lectern isn't published to npm: run "pnpm build" and "pnpm pack:local" in the clone first.
No remote is ever created.`;

export function parseFlags(argv: string[]): Flags & { help: boolean } {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      name: { type: 'string' },
      template: { type: 'string', short: 't' },
      theme: { type: 'string' },
      format: { type: 'string' },
      features: { type: 'string' },
      install: { type: 'boolean' },
      'no-install': { type: 'boolean' },
      git: { type: 'boolean' },
      'no-git': { type: 'boolean' },
      packs: { type: 'string' },
      yes: { type: 'boolean', short: 'y' },
      force: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const format = values.format;
  if (format !== undefined && format !== 'json' && format !== 'md') {
    throw new UsageError(`--format must be json or md (got "${format}")`);
  }
  let features: FeatureKey[] | undefined;
  if (values.features !== undefined) {
    const list = values.features
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    features = [];
    for (const f of list) {
      if (f === 'none') continue;
      if (!(FEATURE_KEYS as readonly string[]).includes(f)) {
        throw new UsageError(`unknown feature "${f}" (choose from ${FEATURE_KEYS.join(', ')})`);
      }
      features.push(f as FeatureKey);
    }
  }
  const tri = (on?: boolean, off?: boolean) => (off ? false : on ? true : undefined);
  return {
    dir: values.name ?? positionals[0],
    template: values.template,
    theme: values.theme,
    format,
    features,
    install: tri(values.install, values['no-install']),
    git: tri(values.git, values['no-git']),
    packs: values.packs,
    yes: !!values.yes,
    force: !!values.force,
    help: !!values.help,
  };
}

export class UsageError extends Error {}

/** Collects answers: flags first, prompts for the rest (unless `--yes` or no prompter). */
export async function resolveAnswers(
  flags: Flags,
  prompter: Prompter | undefined,
  templates: string[],
  templatesRoot = templatesDir(),
): Promise<Answers> {
  const ask = flags.yes ? undefined : prompter;
  const dir =
    flags.dir ??
    (ask
      ? await ask.text({
          message: 'Project name',
          placeholder: 'my-talks',
          initial: 'my-talks',
          validate: validateName,
        })
      : 'my-talks');
  const nameErr = validateName(dir);
  if (nameErr) throw new UsageError(nameErr);

  if (flags.template && !templates.includes(flags.template)) {
    throw new UsageError(
      `unknown template "${flags.template}" (available: ${templates.join(', ')})`,
    );
  }
  const template =
    flags.template ??
    (ask
      ? await ask.select({
          message: 'Template',
          options: templates.map((t) => ({ value: t })),
          initial: templates.includes('blank') ? 'blank' : templates[0],
        })
      : 'blank');

  const theme =
    flags.theme ??
    (ask
      ? await ask.select({
          message: 'Theme',
          options: BUILTIN_THEMES.map((t) => ({ value: t as string })),
          initial: 'light',
        })
      : 'light');

  const format =
    flags.format ??
    (ask
      ? await ask.select<Format>({
          message: 'Deck format',
          options: [
            { value: 'json', label: 'JSON', hint: 'schema-checked, every feature' },
            { value: 'md', label: 'Markdown', hint: 'quick to write' },
          ],
          initial: 'json',
        })
      : 'json');

  const features =
    flags.features ??
    (ask
      ? await ask.multiselect<FeatureKey>({
          message: 'Features (space to toggle)',
          options: FEATURE_KEYS.map((k) => ({ value: k, label: FEATURE_LABELS[k] })),
          initial: templateFeatures(template, templatesRoot),
        })
      : undefined);

  const install =
    flags.install ??
    (ask ? await ask.confirm({ message: 'Install dependencies now?', initial: true }) : false);
  const git =
    flags.git ??
    (ask ? await ask.confirm({ message: 'Initialise a git repository?', initial: true }) : true);

  return { dir, template, theme, format, features, install, git };
}

export interface CreateResult {
  root: string;
  files: string[];
  gitInitialised: boolean;
  installed: boolean;
}

/** Writes the project and runs the optional install and git steps. */
export function createProject(
  cwd: string,
  a: Answers,
  opts: {
    pm?: PackageManager;
    runner?: Runner;
    notice?: (msg: string) => void;
    templates?: string;
    version?: string;
    packs?: Packs;
  } = {},
): CreateResult {
  const root = resolve(cwd, a.dir);
  const notice = opts.notice ?? ((m: string) => console.warn(m));
  const runner = opts.runner ?? realRunner;
  const pm = opts.pm ?? detectPackageManager();
  const files = projectFiles(a, {
    templates: opts.templates,
    version: opts.version,
    packs: opts.packs,
    root,
  });
  mkdirSync(root, { recursive: true });
  writeFiles(root, files);

  let installed = false;
  if (a.install) {
    const status = runner.run(pm, ['install'], root);
    installed = status === 0;
    if (!installed) notice(`Dependency install did not finish; run "${pm} install" in ${a.dir}.`);
  }

  let gitInitialised = false;
  if (a.git) {
    if (existsSync(join(root, '.git'))) {
      notice('A git repository already exists here; leaving it as it is.');
    } else if (runner.run('git', ['--version'], root, true) === null) {
      notice('git was not found, so no repository was created. Everything else is ready.');
    } else if (runner.run('git', ['init', '-q'], root, true) === 0) {
      gitInitialised = true;
      runner.run('git', ['add', '-A'], root, true);
      const c = runner.run(
        'git',
        ['commit', '-q', '-m', 'Initial commit from create-lectern'],
        root,
        true,
      );
      if (c !== 0) {
        notice('Repository created, but the first commit failed (is git user.name/email set?).');
      }
    } else {
      notice('git init failed; no repository was created.');
    }
  }
  return {
    root,
    files: [...files.map((f) => f.path), 'assets/.gitkeep'],
    gitInitialised,
    installed,
  };
}

// ------------------------------------------------------------------ clack adapter

async function clackPrompter(): Promise<Prompter> {
  const p = await import('@clack/prompts');
  const check = <T>(v: T): Exclude<T, symbol> => {
    if (p.isCancel(v)) {
      p.cancel('Cancelled.');
      throw new Cancelled();
    }
    return v as Exclude<T, symbol>;
  };
  return {
    text: async (o) =>
      check(
        await p.text({
          message: o.message,
          placeholder: o.placeholder,
          defaultValue: o.initial,
          validate: o.validate
            ? (v) => o.validate!(v === undefined || v === '' ? (o.initial ?? '') : v)
            : undefined,
        }),
      ),
    select: async (o) =>
      check(
        await p.select({
          message: o.message,
          options: o.options.map((x) => ({
            value: x.value,
            label: x.label ?? x.value,
            hint: x.hint,
          })),
          initialValue: o.initial,
        } as Parameters<typeof p.select>[0]),
      ) as never,
    multiselect: async (o) =>
      check(
        await p.multiselect({
          message: o.message,
          options: o.options.map((x) => ({ value: x.value, label: x.label ?? x.value })),
          initialValues: o.initial,
          required: false,
        } as Parameters<typeof p.multiselect>[0]),
      ) as never,
    confirm: async (o) => check(await p.confirm({ message: o.message, initialValue: o.initial })),
    intro: (m) => p.intro(m),
    outro: (m) => p.outro(m),
    info: (m) => p.log.info(m),
    warn: (m) => p.log.warn(m),
  };
}

// ------------------------------------------------------------------ main

export interface MainOptions {
  cwd?: string;
  prompter?: Prompter;
  runner?: Runner;
  interactive?: boolean;
  pm?: PackageManager;
  templates?: string;
  /** Default tarball folder when `--packs` isn't given. */
  packs?: string;
}

export async function main(argv: string[], o: MainOptions = {}): Promise<number> {
  const cwd = o.cwd ?? process.cwd();
  let flags: ReturnType<typeof parseFlags>;
  try {
    flags = parseFlags(argv);
  } catch (e) {
    console.error(`create-lectern: ${(e as Error).message}\n\n${HELP}`);
    return 2;
  }
  if (flags.help) {
    console.log(HELP);
    return 0;
  }
  const interactive = o.interactive ?? (!!process.stdin.isTTY && !!process.stdout.isTTY);
  const prompter = o.prompter ?? (interactive && !flags.yes ? await clackPrompter() : undefined);
  const say = {
    info: (m: string) => (prompter ? prompter.info(m) : console.log(m)),
    warn: (m: string) => (prompter ? prompter.warn(m) : console.warn(m)),
  };
  const templates = listTemplates(o.templates ?? templatesDir());
  if (!templates.length) {
    console.error('create-lectern: no templates found (broken install?)');
    return 1;
  }
  const packsDir = flags.packs ? resolve(cwd, flags.packs) : (o.packs ?? defaultPacksDir());
  const packs = findPacks(packsDir);
  if (!packs) {
    const v = ownVersion();
    console.error(
      `create-lectern: Lectern's packages aren't in ${packsDir} (looked for gracesoft-lectern-${v}.tgz and gracesoft-lectern-cli-${v}.tgz).\n` +
        'Lectern isn\'t published to npm. Run "pnpm build" and "pnpm pack:local" in your Lectern clone, or pass --packs <dir>.',
    );
    return 1;
  }

  try {
    prompter?.intro('GraceSoft Lectern');
    const answers = await resolveAnswers(flags, prompter, templates, o.templates);
    const root = resolve(cwd, answers.dir);
    const clash = existingEntries(root);
    if (clash.length && !flags.force) {
      const ok =
        prompter && !flags.yes
          ? await prompter.confirm({
              message: `${relative(cwd, root) || '.'} is not empty (${clash.slice(0, 3).join(', ')}${clash.length > 3 ? ', …' : ''}). Write into it anyway?`,
              initial: false,
            })
          : false;
      if (!ok) {
        console.error(
          `create-lectern: ${root} is not empty. Choose another directory or pass --force.`,
        );
        return 1;
      }
    }
    const pm = o.pm ?? detectPackageManager();
    const result = createProject(cwd, answers, {
      pm,
      runner: o.runner,
      notice: say.warn,
      templates: o.templates,
      packs,
    });
    const relPath = relative(cwd, result.root) || '.';
    const rel = relPath.startsWith('..') ? result.root : relPath;
    const steps = [
      rel === '.' ? undefined : `cd ${rel.includes(' ') ? JSON.stringify(rel) : rel}`,
      result.installed ? undefined : `${pm} install`,
      runScript(pm, 'dev'),
    ].filter(Boolean);
    const done = `Created ${rel} (${answers.template}, ${answers.theme}, ${answers.format}).\nNext:\n  ${steps.join('\n  ')}`;
    if (prompter) prompter.outro(done);
    else console.log(done);
    return 0;
  } catch (e) {
    if (e instanceof Cancelled) return 130;
    if (e instanceof UsageError) {
      console.error(`create-lectern: ${e.message}`);
      return 2;
    }
    console.error(`create-lectern: ${(e as Error).message}`);
    return 1;
  }
}
