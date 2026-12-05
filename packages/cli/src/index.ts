import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { build } from './build.js';
import { convert, listTemplates, newDeck, validate } from './commands.js';
import { loadConfig } from './config.js';
import { dev } from './dev.js';
import { createLogger } from './log.js';

export { defineConfig, loadConfig, type LecternConfig, type DeckSettings } from './config.js';
export { build, stripNotes, type BuildOptions, type BuildResult } from './build.js';
export {
  validate,
  newDeck,
  convert,
  slugify,
  templateDeck,
  writeDeckFile,
  listTemplates,
  templatesDir,
  SCHEMA_REF,
} from './commands.js';
export { dev } from './dev.js';
export { discoverDecks, checkDeck, resolveDeckPath } from './project.js';
export { scanForSecrets } from './secrets.js';

function version(): string {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
    version: string;
  };
  return pkg.version;
}

export const HELP = `GraceSoft Lectern — slide decks as data

Usage: lectern <command> [options]

Commands
  dev                         Serve every deck with live reload
      --port <n>              Port (default 4321)
      --host <host>           Host (default 127.0.0.1)
  build                       Build every deck into dist/<slug>/
      --deck <slug>           Build only one deck
      --out <dir>             Output directory (default from config, else dist)
      --strip-notes           Audience build: remove speaker notes
      --encrypt               Encrypt decks (passphrase from LECTERN_PASSPHRASE or a prompt)
      --no-index              Skip the generated deck index page
  new deck <name>             Create decks/<slug>/
      --template <name>       Starter template (default blank)
      --format json|md        Deck format (default json)
      --theme <theme>         Theme for the new deck
  validate [--deck <slug>]    Check schema, paths, themes, remote URLs and secrets
  convert <deck.md>           Upgrade a Markdown deck to JSON (one-way)
      --out <file>            Output file (default deck.json next to the source)
      --force                 Overwrite an existing file
  help                        Show this help
  --version                   Print the version

Exit codes: 0 success (warnings allowed), 1 errors, 2 usage error.
`;

export async function main(argv: string[], cwd = process.cwd()): Promise<number> {
  const log = createLogger();
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        deck: { type: 'string' },
        out: { type: 'string' },
        port: { type: 'string' },
        host: { type: 'string' },
        template: { type: 'string' },
        format: { type: 'string' },
        theme: { type: 'string' },
        'strip-notes': { type: 'boolean' },
        encrypt: { type: 'boolean' },
        'no-index': { type: 'boolean' },
        force: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
    });
  } catch (e) {
    log.error((e as Error).message);
    console.error('\nRun `lectern help` for usage.');
    return 2;
  }
  const { values: o, positionals } = parsed;
  const [cmd, ...rest] = positionals;
  if (o.version) {
    console.log(version());
    return 0;
  }
  if (o.help || !cmd || cmd === 'help') {
    console.log(HELP);
    return cmd || o.help ? 0 : 2;
  }
  const project = await loadConfig(cwd);

  switch (cmd) {
    case 'build': {
      const r = await build(
        project,
        {
          deck: o.deck,
          outDir: o.out,
          stripNotes: o['strip-notes'] ? true : undefined,
          encrypt: o.encrypt ? true : undefined,
          index: o['no-index'] ? false : undefined,
        },
        log,
      );
      return r.ok ? 0 : 1;
    }
    case 'validate': {
      const r = validate(project, log, o.deck);
      return r.errors ? 1 : 0;
    }
    case 'new': {
      const [kind, ...nameParts] = rest;
      const name = nameParts.join(' ');
      if (kind !== 'deck' || !name) {
        log.error('usage: lectern new deck <name> [--template <name>] [--format json|md]');
        const t = listTemplates();
        if (t.length) console.error(`templates: ${t.join(', ')}`);
        return 2;
      }
      if (o.format && o.format !== 'json' && o.format !== 'md') {
        log.error('--format must be json or md');
        return 2;
      }
      return newDeck(
        project,
        name,
        { template: o.template, format: o.format as 'json' | 'md' | undefined, theme: o.theme },
        log,
      )
        ? 0
        : 1;
    }
    case 'convert': {
      if (!rest[0]) {
        log.error('usage: lectern convert <deck.md> [--out <file>] [--force]');
        return 2;
      }
      return convert(rest[0], { out: o.out, force: o.force }, log) ? 0 : 1;
    }
    case 'dev': {
      const port = o.port ? Number(o.port) : undefined;
      if (port !== undefined && !(port >= 0 && port < 65536)) {
        log.error('--port must be a number between 0 and 65535');
        return 2;
      }
      const server = await dev(project, { port, host: o.host }, log);
      await new Promise<void>((resolve) => {
        const stop = () => {
          void server.close().then(resolve);
        };
        process.once('SIGINT', stop);
        process.once('SIGTERM', stop);
      });
      return 0;
    }
    default:
      log.error(`unknown command "${cmd}"`);
      console.error('\nRun `lectern help` for usage.');
      return 2;
  }
}
