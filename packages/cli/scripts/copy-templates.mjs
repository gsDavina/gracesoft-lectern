// Copies the shared, data-only starter templates into a package (default: the CLI package).
import { cpSync, existsSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const target = resolve(process.argv[2] ?? resolve(here, '..'), 'templates');
const source = resolve(here, '../../../templates');
if (existsSync(target)) rmSync(target, { recursive: true });
if (existsSync(source)) cpSync(source, target, { recursive: true });
