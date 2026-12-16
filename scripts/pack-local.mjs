// Packs each package into packs/ so projects outside this repo can install Lectern without npm.
// Run `pnpm build` first. pnpm rewrites workspace:* to real versions in the tarballs.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const out = join(root, 'packs');
rmSync(out, { recursive: true, force: true });
mkdirSync(out);

for (const pkg of ['core', 'cli', 'create-lectern']) {
  execFileSync('pnpm', ['pack', '--pack-destination', out], {
    cwd: join(root, 'packages', pkg),
    stdio: ['ignore', 'ignore', 'inherit'],
    shell: process.platform === 'win32',
  });
}
for (const file of readdirSync(out)) console.log(`packs/${file}`);
