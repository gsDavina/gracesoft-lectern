// Verifies that each published tarball holds only intended files (npm pack --dry-run).
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const common = [/^package\.json$/, /^README\.md$/, /^LICENSE$/];
const packages = {
  core: {
    allow: [/^dist\/[\w./-]+\.(js|css|json|d\.ts)$/],
    require: [
      'README.md',
      'LICENSE',
      'dist/lectern.iife.js',
      'dist/lectern.css',
      'dist/schema.json',
      'dist/types/index.d.ts',
    ],
  },
  cli: {
    allow: [
      /^bin\/lectern\.js$/,
      /^dist\/[\w./-]+\.(js|d\.ts)$/,
      /^templates\/README\.md$/,
      /^templates\/[\w-]+\/(deck\.json|tokens\.css)$/,
    ],
    require: [
      'README.md',
      'LICENSE',
      'bin/lectern.js',
      'dist/index.js',
      'templates/blank/deck.json',
    ],
  },
  'create-lectern': {
    allow: [/^bin\/create-lectern\.js$/, /^dist\/[\w./-]+\.(js|d\.ts)$/],
    require: ['README.md', 'LICENSE', 'bin/create-lectern.js', 'dist/index.js'],
  },
};
const forbidden = /(^|\/)(src|test|node_modules)\/|\.map$|\.env|tsconfig|\.test\./;

let failed = false;
for (const [dir, rules] of Object.entries(packages)) {
  const out = execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
    cwd: resolve(root, 'packages', dir),
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  const start = out.search(/^[[{]/m);
  const parsed = JSON.parse(out.slice(start));
  // npm < 11 prints an array; npm 11+ prints an object keyed by package name.
  const info = Array.isArray(parsed) ? parsed[0] : Object.values(parsed)[0];
  const files = info.files.map((f) => f.path.split(String.fromCharCode(92)).join('/'));
  const unexpected = files.filter(
    (f) => forbidden.test(f) || ![...common, ...rules.allow].some((re) => re.test(f)),
  );
  const missing = rules.require.filter((f) => !files.includes(f));
  const ok = !unexpected.length && !missing.length;
  if (!ok) failed = true;
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${info.name}@${info.version}: ${files.length} files, ${(info.size / 1024).toFixed(1)} KiB`,
  );
  for (const f of unexpected) console.log(`       unexpected: ${f}`);
  for (const f of missing) console.log(`       missing:    ${f}`);
}
process.exit(failed ? 1 : 0);
