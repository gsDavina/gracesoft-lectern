// Fails when a core bundle grows past its gzip budget (see docs/performance.md).
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { resolve } from 'node:path';

/** Gzip budgets in KiB. Raise a budget only on purpose, in the same PR as the growth. */
export const BUDGETS = {
  'lectern.iife.js': 18, // runtime for built decks: renderer, navigation, motion, presenter, unlock
  'index.js': 18, // ESM runtime entry
  'model.js': 12, // parser and validation (zod and yaml are dependencies, not bundled)
  'crypto.js': 2,
  'lectern.css': 7, // engine + print + built-in themes
};

const dist = resolve(import.meta.dirname, '../packages/core/dist');
let failed = false;
for (const [file, budget] of Object.entries(BUDGETS)) {
  const kib = gzipSync(readFileSync(resolve(dist, file)), { level: 9 }).length / 1024;
  const ok = kib <= budget;
  if (!ok) failed = true;
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${file.padEnd(16)} ${kib.toFixed(1).padStart(5)} KiB gz (budget ${budget} KiB)`,
  );
}
process.exit(failed ? 1 : 0);
