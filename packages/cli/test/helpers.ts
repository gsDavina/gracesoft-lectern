import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { main } from '../src/index.js';

export function tempProject(files: Record<string, string | object>): string {
  const root = mkdtempSync(join(tmpdir(), 'lectern-'));
  for (const [path, content] of Object.entries(files)) {
    const file = join(root, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content, null, 2));
  }
  return root;
}

export function copyInto(root: string, from: string, to: string): void {
  cpSync(from, join(root, to), { recursive: true });
}

/** Runs the CLI in-process, capturing output. */
export async function run(
  root: string,
  ...args: string[]
): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const log = console.log;
  const warn = console.warn;
  const error = console.error;
  console.log = (...a: unknown[]) => out.push(a.join(' '));
  console.warn = (...a: unknown[]) => err.push(a.join(' '));
  console.error = (...a: unknown[]) => err.push(a.join(' '));
  try {
    const code = await main(args, root);
    return { code, out: out.join('\n'), err: err.join('\n') };
  } finally {
    console.log = log;
    console.warn = warn;
    console.error = error;
  }
}

/** Extracts the embedded deck payload from a built page. */
export function payload(html: string): any {
  const m = /<script type="application\/json" id="gs-deck">([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new Error('no payload');
  return JSON.parse(m[1]!);
}

export const read = (root: string, p: string) => readFileSync(join(root, p), 'utf8');

export const slide = (text: string, extra: object = {}) => ({
  title: text,
  blocks: [{ type: 'heading', text }],
  ...extra,
});
export const deck = (title: string, slides: object[], extra: object = {}) => ({
  version: 1,
  meta: { title },
  slides,
  ...extra,
});
