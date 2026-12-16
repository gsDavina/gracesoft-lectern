import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listTemplates, main as lectern, templatesDir } from '@gracesoft/lectern-cli';
import { BUILTIN_THEMES, lintThemeCss, parseDeck } from '@gracesoft/lectern/model';
import {
  Cancelled,
  createProject,
  detectPackageManager,
  main,
  parseFlags,
  projectFiles,
  runScript,
  templateFeatures,
  type Prompter,
  type Runner,
} from '../src/index.js';

const TEMPLATES = templatesDir();
const temp = () => mkdtempSync(join(tmpdir(), 'create-lectern-'));
const VERSION = (
  JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
    version: string;
  }
).version;

/** A folder holding (empty) tarballs named like `pnpm pack:local` output. */
function fakePacks(dir = temp()): string {
  mkdirSync(dir, { recursive: true });
  for (const name of [`gracesoft-lectern-${VERSION}.tgz`, `gracesoft-lectern-cli-${VERSION}.tgz`])
    writeFileSync(join(dir, name), '');
  return dir;
}

function tree(root: string, dir = root): Record<string, string> {
  const out: Record<string, string> = {};
  for (const n of readdirSync(dir, { withFileTypes: true })) {
    if (n.name === '.git') continue;
    const p = join(dir, n.name);
    if (n.isDirectory()) Object.assign(out, tree(root, p));
    else out[relative(root, p).split('\\').join('/')] = readFileSync(p, 'utf8');
  }
  return out;
}

/** A runner that records commands instead of running them. */
function fakeRunner(opts: { gitMissing?: boolean; installFails?: boolean } = {}) {
  const calls: string[] = [];
  const runner: Runner = {
    run(cmd, args) {
      calls.push([cmd, ...args].join(' '));
      if (cmd === 'git' && opts.gitMissing) return null;
      if (args[0] === 'install' && opts.installFails) return 1;
      return 0;
    },
  };
  return { runner, calls };
}

/** A prompter that answers from a script and records what it was asked. */
function scripted(answers: unknown[]): Prompter & { asked: string[] } {
  const queue = [...answers];
  const asked: string[] = [];
  const next = (message: string) => {
    asked.push(message);
    if (!queue.length) throw new Error(`unexpected prompt: ${message}`);
    const v = queue.shift();
    if (v instanceof Cancelled) throw v;
    return Promise.resolve(v as never);
  };
  return {
    asked,
    text: (o) => next(o.message),
    select: (o) => next(o.message),
    multiselect: (o) => next(o.message),
    confirm: (o) => next(o.message),
    intro: () => {},
    outro: () => {},
    info: () => {},
    warn: () => {},
  };
}

let logs: string[];
beforeEach(() => {
  logs = [];
  for (const k of ['log', 'warn', 'error'] as const) {
    vi.spyOn(console, k).mockImplementation((...a: unknown[]) => void logs.push(a.join(' ')));
  }
});
afterEach(() => vi.restoreAllMocks());

const TEMPLATE_NAMES = listTemplates(TEMPLATES);

describe('templates are data only', () => {
  it('ships the expected starter templates', () => {
    expect(TEMPLATE_NAMES).toEqual([
      'blank',
      'conference-talk',
      'lightning-talk',
      'pitch-deck',
      'product-demo',
      'sermon',
      'workshop',
    ]);
  });

  it.each(TEMPLATE_NAMES)('%s holds only deck.json and tokens.css, with no script or HTML', (t) => {
    const files = readdirSync(join(TEMPLATES, t));
    for (const f of files) expect(['deck.json', 'tokens.css']).toContain(f);
    const json = readFileSync(join(TEMPLATES, t, 'deck.json'), 'utf8');
    expect(json).not.toMatch(/<\s*\/?\s*(script|iframe|style|object|embed|img|a|div|span)\b/i);
    expect(json).not.toMatch(/javascript:|data:|\bon[a-z]+\s*=/i);
    expect(parseDeck(json, { format: 'json' }).ok).toBe(true);
    if (files.includes('tokens.css')) {
      const css = readFileSync(join(TEMPLATES, t, 'tokens.css'), 'utf8');
      expect(lintThemeCss(css).filter((i) => i.level === 'error')).toEqual([]);
      expect(css).not.toMatch(/url\(|@import|expression\(/i);
    }
  });
});

describe('every template × theme × format scaffolds, validates and builds', () => {
  const combos = TEMPLATE_NAMES.flatMap((t) =>
    BUILTIN_THEMES.flatMap((th) => (['json', 'md'] as const).map((f) => [t, th, f] as const)),
  );
  it.each(combos)('%s / %s / %s', async (template, theme, format) => {
    const cwd = temp();
    const r = createProject(
      cwd,
      { dir: 'talk', template, theme, format, install: false, git: false },
      { templates: TEMPLATES, runner: fakeRunner().runner, notice: () => {} },
    );
    expect(existsSync(join(r.root, `decks/main/deck.${format}`))).toBe(true);
    expect(await lectern(['validate'], r.root)).toBe(0);
    expect(await lectern(['build'], r.root)).toBe(0);
    const html = readFileSync(join(r.root, 'dist/main/index.html'), 'utf8');
    expect(html).toContain('<title>Talk</title>');
    const payload = JSON.parse(/id="gs-deck">([\s\S]*?)<\/script>/.exec(html)![1]!);
    expect(payload.meta.theme).toBe(theme);
  });
});

describe('generated files', () => {
  const base = { dir: 'my-talks', template: 'blank', theme: 'gracesoft', format: 'json' as const };

  it('JSON decks reference the schema; Markdown decks have frontmatter', () => {
    const json = projectFiles(base, { templates: TEMPLATES, version: '1.2.3' });
    const deck = JSON.parse(json.find((f) => f.path === 'decks/main/deck.json')!.content);
    expect(deck.$schema).toBe('../../node_modules/@gracesoft/lectern/dist/schema.json');
    const md = projectFiles({ ...base, format: 'md' }, { templates: TEMPLATES, version: '1.2.3' });
    expect(md.find((f) => f.path === 'decks/main/deck.md')!.content).toMatch(/^---\nversion: 1/);
  });

  it('package.json has dev/build/validate scripts and pinned lectern devDependencies', () => {
    const files = projectFiles(base, { templates: TEMPLATES, version: '1.2.3' });
    const pkg = JSON.parse(files.find((f) => f.path === 'package.json')!.content);
    expect(pkg).toMatchObject({
      name: 'my-talks',
      private: true,
      scripts: { dev: 'lectern dev', build: 'lectern build', validate: 'lectern validate' },
      devDependencies: { '@gracesoft/lectern': '^1.2.3', '@gracesoft/lectern-cli': '^1.2.3' },
    });
  });

  it('.gitignore covers dependencies, output and secrets', () => {
    const files = projectFiles(base, { templates: TEMPLATES, version: '1.2.3' });
    const lines = files.find((f) => f.path === '.gitignore')!.content.split('\n');
    for (const l of ['node_modules/', 'dist/', '.lectern/', '.env']) expect(lines).toContain(l);
  });

  it('with packs, devDependencies are file: paths to the tarballs relative to the project', () => {
    const files = projectFiles(base, {
      templates: TEMPLATES,
      version: '1.2.3',
      root: join(tmpdir(), 'work', 'my-talks'),
      packs: {
        lectern: join(tmpdir(), 'lectern', 'packs', 'gracesoft-lectern-1.2.3.tgz'),
        cli: join(tmpdir(), 'lectern', 'packs', 'gracesoft-lectern-cli-1.2.3.tgz'),
      },
    });
    const pkg = JSON.parse(files.find((f) => f.path === 'package.json')!.content);
    expect(pkg.devDependencies).toEqual({
      '@gracesoft/lectern': 'file:../../lectern/packs/gracesoft-lectern-1.2.3.tgz',
      '@gracesoft/lectern-cli': 'file:../../lectern/packs/gracesoft-lectern-cli-1.2.3.tgz',
    });
  });

  it('config uses a type-only import and escapes quotes', () => {
    const files = projectFiles(
      { ...base, dir: "o'brien" },
      { templates: TEMPLATES, version: '1.2.3' },
    );
    const cfg = files.find((f) => f.path === 'lectern.config.ts')!.content;
    expect(cfg).toContain("import type { LecternConfig } from '@gracesoft/lectern-cli';");
    expect(cfg).toContain('satisfies LecternConfig');
    expect(cfg).toContain("title: 'O\\'brien'");
  });

  it('copies template tokens into themes/ when the template has them', () => {
    const p = projectFiles({ ...base, template: 'pitch-deck' }, { templates: TEMPLATES });
    expect(p.map((f) => f.path)).toContain('themes/tokens.css');
    const b = projectFiles(base, { templates: TEMPLATES });
    expect(b.map((f) => f.path)).not.toContain('themes/tokens.css');
  });

  it('feature toggles switch features on and off; omitted keeps the template', () => {
    const on = projectFiles(
      { ...base, template: 'workshop', features: ['counter'] },
      { templates: TEMPLATES },
    );
    const deck = JSON.parse(on.find((f) => f.path === 'decks/main/deck.json')!.content);
    expect(deck.features.counter).toMatchObject({ enabled: true, format: 'h.v/total' });
    expect(deck.features.timing).toMatchObject({ enabled: false, secondsPerSlide: 120 });
    expect(deck.features.progress).toEqual({ enabled: false });
    expect(templateFeatures('sermon', TEMPLATES)).toEqual([
      'verticalIndicator',
      'timing',
      'sectionLabel',
    ]);
    const keep = projectFiles({ ...base, template: 'sermon' }, { templates: TEMPLATES });
    const sermon = JSON.parse(keep.find((f) => f.path === 'decks/main/deck.json')!.content);
    expect(sermon.features.counter).toBe(false);
  });
});

describe('package manager', () => {
  it('detects npm, pnpm, yarn and bun from npm_config_user_agent', () => {
    expect(detectPackageManager('pnpm/9.15.9 npm/? node/v22.0.0 linux x64')).toBe('pnpm');
    expect(detectPackageManager('yarn/4.1.0 npm/? node/v22.0.0')).toBe('yarn');
    expect(detectPackageManager('bun/1.1.0 npm/? node/v22.0.0')).toBe('bun');
    expect(detectPackageManager('npm/10.8.0 node/v22.0.0 win32 x64')).toBe('npm');
    expect(detectPackageManager('')).toBe('npm');
    expect(runScript('npm', 'dev')).toBe('npm run dev');
    expect(runScript('pnpm', 'dev')).toBe('pnpm dev');
  });

  it('installs with the detected package manager and reports failures', () => {
    const cwd = temp();
    const { runner, calls } = fakeRunner({ installFails: true });
    const notices: string[] = [];
    const r = createProject(
      cwd,
      { dir: 'x', template: 'blank', theme: 'light', format: 'json', install: true, git: false },
      { templates: TEMPLATES, runner, pm: 'pnpm', notice: (m) => notices.push(m) },
    );
    expect(calls).toEqual(['pnpm install']);
    expect(r.installed).toBe(false);
    expect(notices.join()).toMatch(/pnpm install/);
  });
});

describe('git', () => {
  const answers = { template: 'blank', theme: 'light', format: 'json' as const, install: false };

  it('git: yes runs init, add and commit, and never adds a remote', () => {
    const { runner, calls } = fakeRunner();
    const r = createProject(
      temp(),
      { ...answers, dir: 'g', git: true },
      { templates: TEMPLATES, runner, notice: () => {} },
    );
    expect(r.gitInitialised).toBe(true);
    expect(calls).toEqual([
      'git --version',
      'git init -q',
      'git add -A',
      'git commit -q -m Initial commit from create-lectern',
    ]);
    expect(calls.join('\n')).not.toMatch(/remote|push/);
  });

  it('git: no runs nothing', () => {
    const { runner, calls } = fakeRunner();
    createProject(
      temp(),
      { ...answers, dir: 'g', git: false },
      { templates: TEMPLATES, runner, notice: () => {} },
    );
    expect(calls).toEqual([]);
  });

  it('git missing: continues with a notice', () => {
    const { runner } = fakeRunner({ gitMissing: true });
    const notices: string[] = [];
    const r = createProject(
      temp(),
      { ...answers, dir: 'g', git: true },
      { templates: TEMPLATES, runner, notice: (m) => notices.push(m) },
    );
    expect(r.gitInitialised).toBe(false);
    expect(notices.join()).toMatch(/git was not found/);
    expect(existsSync(join(r.root, 'package.json'))).toBe(true);
  });

  const hasGit = spawnSync('git', ['--version']).status === 0;
  it.skipIf(!hasGit)('with real git: a repository with one commit and no remote', () => {
    const r = createProject(
      temp(),
      { ...answers, dir: 'real', git: true },
      { templates: TEMPLATES, notice: () => {} },
    );
    expect(existsSync(join(r.root, '.git'))).toBe(true);
    const remotes = spawnSync('git', ['remote'], { cwd: r.root, encoding: 'utf8' });
    expect(remotes.stdout.trim()).toBe('');
  });
});

describe('main()', () => {
  const quiet = {
    runner: fakeRunner().runner,
    templates: TEMPLATES,
    interactive: false,
    packs: fakePacks(),
  };

  it('stops before writing anything when the tarballs are missing', async () => {
    const cwd = temp();
    const empty = temp();
    expect(await main(['talk', '--yes'], { ...quiet, cwd, packs: empty })).toBe(1);
    expect(logs.join('\n')).toMatch(/pnpm pack:local/);
    expect(existsSync(join(cwd, 'talk'))).toBe(false);
  });

  it('--packs points at the tarballs, relative to the current directory', async () => {
    const cwd = temp();
    fakePacks(join(cwd, 'lectern', 'packs'));
    const code = await main(['talk', '--yes', '--no-git', '--packs', 'lectern/packs'], {
      ...quiet,
      cwd,
      packs: temp(),
    });
    expect(code).toBe(0);
    const pkg = JSON.parse(readFileSync(join(cwd, 'talk', 'package.json'), 'utf8'));
    expect(pkg.devDependencies['@gracesoft/lectern-cli']).toBe(
      `file:../lectern/packs/gracesoft-lectern-cli-${VERSION}.tgz`,
    );
  });

  it('non-interactive flags and interactive answers produce identical projects', async () => {
    const a = temp();
    const b = temp();
    const flags = ['talk', '--template', 'conference-talk', '--theme', 'dark', '--format', 'md'];
    expect(
      await main([...flags, '--features', 'counter,timing', '--no-install', '--no-git', '--yes'], {
        ...quiet,
        cwd: a,
      }),
    ).toBe(0);
    const prompter = scripted([
      'talk',
      'conference-talk',
      'dark',
      'md',
      ['counter', 'timing'],
      false,
      false,
    ]);
    expect(await main([], { ...quiet, cwd: b, prompter })).toBe(0);
    expect(prompter.asked).toEqual([
      'Project name',
      'Template',
      'Theme',
      'Deck format',
      'Features (space to toggle)',
      'Install dependencies now?',
      'Initialise a git repository?',
    ]);
    expect(tree(join(b, 'talk'))).toEqual(tree(join(a, 'talk')));
  });

  it('flags skip the matching prompts', async () => {
    const prompter = scripted([['progress'], false]);
    const code = await main(
      ['x', '--template', 'blank', '--theme', 'light', '--format', 'json', '--no-install'],
      { ...quiet, cwd: temp(), prompter },
    );
    expect(code).toBe(0);
    expect(prompter.asked).toEqual(['Features (space to toggle)', 'Initialise a git repository?']);
  });

  it('refuses a non-empty directory without --force, and asks when interactive', async () => {
    const cwd = temp();
    mkdirSync(join(cwd, 'busy'));
    writeFileSync(join(cwd, 'busy', 'notes.txt'), 'keep me');
    expect(await main(['busy', '--yes', '--no-git'], { ...quiet, cwd })).toBe(1);
    expect(logs.join('\n')).toMatch(/not empty/);
    expect(existsSync(join(cwd, 'busy', 'package.json'))).toBe(false);

    const no = scripted(['blank', 'light', 'json', [], false, false, false]);
    expect(await main(['busy'], { ...quiet, cwd, prompter: no })).toBe(1);
    expect(no.asked.at(-1)).toMatch(/not empty/);

    expect(await main(['busy', '--yes', '--no-git', '--force'], { ...quiet, cwd })).toBe(0);
    expect(readFileSync(join(cwd, 'busy', 'notes.txt'), 'utf8')).toBe('keep me');
  });

  it('an empty existing directory (or one with only .git) is fine', async () => {
    const cwd = temp();
    mkdirSync(join(cwd, 'empty', '.git'), { recursive: true });
    expect(await main(['empty', '--yes', '--no-git'], { ...quiet, cwd })).toBe(0);
  });

  it('usage errors exit 2', async () => {
    expect(await main(['x', '--format', 'yaml', '--yes'], { ...quiet, cwd: temp() })).toBe(2);
    expect(await main(['x', '--features', 'sparkles', '--yes'], { ...quiet, cwd: temp() })).toBe(2);
    expect(await main(['x', '--template', 'nope', '--yes'], { ...quiet, cwd: temp() })).toBe(2);
  });

  it('cancelling a prompt exits 130 and writes nothing', async () => {
    const cwd = temp();
    const prompter = scripted(['talk', new Cancelled()]);
    expect(await main([], { ...quiet, cwd, prompter })).toBe(130);
    expect(existsSync(join(cwd, 'talk'))).toBe(false);
  });

  it('--yes uses defaults: blank, light, json, git on, no install', async () => {
    const cwd = temp();
    const { runner, calls } = fakeRunner();
    expect(await main(['--yes'], { ...quiet, runner, cwd })).toBe(0);
    expect(existsSync(join(cwd, 'my-talks', 'decks/main/deck.json'))).toBe(true);
    expect(calls.some((c) => c.startsWith('git init'))).toBe(true);
    expect(calls.some((c) => c.endsWith('install'))).toBe(false);
  });

  it('--help prints usage', async () => {
    expect(await main(['--help'], quiet)).toBe(0);
    expect(logs.join()).toMatch(/Usage: create-lectern/);
    expect(parseFlags(['--name', 'n', '--no-git']).git).toBe(false);
  });
});
