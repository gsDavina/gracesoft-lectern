import { existsSync, readFileSync, statSync, watch, writeFileSync, type FSWatcher } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { build } from './build.js';
import { loadConfig, type LoadedConfig } from './config.js';
import { CSP } from './html.js';
import type { Logger } from './log.js';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

const RELOAD_JS = `(function () {
  var es = new EventSource('/__lectern/events');
  es.addEventListener('reload', function () { location.reload(); });
})();
`;

export interface DevServer {
  url: string;
  close(): Promise<void>;
  /** Resolves after the next rebuild completes (for tests). */
  rebuilt(): Promise<void>;
}

/**
 * `lectern dev`: builds every deck into `.lectern/dev`, serves it with the same strict CSP
 * as production, and live-reloads open pages when decks, themes, assets or config change.
 */
export async function dev(
  initial: LoadedConfig,
  opts: { port?: number; host?: string },
  log: Logger,
): Promise<DevServer> {
  let project = initial;
  const out = resolve(project.root, '.lectern', 'dev');
  const clients = new Set<ServerResponse>();
  let waiters: Array<() => void> = [];

  const rebuild = async (): Promise<void> => {
    try {
      project = await loadConfig(project.root);
      const r = await build(
        project,
        {
          outDir: out,
          index: true,
          csp: false,
          scripts: ['/__lectern/reload.js'],
          encrypt: false,
          passphrase: async () => '',
        },
        log,
      );
      if (!r.ok) log.warn('some decks failed to build; fix the errors above and save again');
    } catch (e) {
      log.error((e as Error).message);
    }
    for (const c of clients) c.write('event: reload\ndata: {}\n\n');
    const w = waiters;
    waiters = [];
    w.forEach((f) => f());
  };
  await rebuild();

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname === '/__lectern/events') {
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      });
      res.write(': connected\n\n');
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }
    if (url.pathname === '/__lectern/reload.js') {
      res.writeHead(200, { 'content-type': TYPES['.js']!, 'cache-control': 'no-store' });
      res.end(RELOAD_JS);
      return;
    }
    let file = normalize(join(out, decodeURIComponent(url.pathname)));
    if (!file.startsWith(out)) {
      res.writeHead(403).end();
      return;
    }
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file)) {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
      return;
    }
    res.writeHead(200, {
      'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
      'content-security-policy': CSP,
      'cache-control': 'no-store',
    });
    res.end(readFileSync(file));
  });

  const host = opts.host ?? '127.0.0.1';
  await new Promise<void>((ok, fail) => {
    server.once('error', fail);
    server.listen(opts.port ?? 4321, host, () => ok());
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : (opts.port ?? 4321);
  const url = `http://${host}:${port}/`;

  let timer: NodeJS.Timeout | null = null;
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void rebuild();
    }, 80);
  };
  const watchers: FSWatcher[] = [];
  for (const p of [project.config.decksDir, 'themes', 'assets']) {
    const dir = resolve(project.root, p);
    if (existsSync(dir)) watchers.push(watch(dir, { recursive: true }, schedule));
  }
  if (project.file) watchers.push(watch(project.file, schedule));
  writeFileSync(join(out, '.dev'), url);
  log.info(`Lectern dev server running at ${url}`);

  return {
    url,
    rebuilt: () => new Promise<void>((r) => waiters.push(r)),
    close: async () => {
      watchers.forEach((w) => w.close());
      for (const c of clients) c.end();
      await new Promise<void>((r) => server.close(() => r()));
    },
  };
}
