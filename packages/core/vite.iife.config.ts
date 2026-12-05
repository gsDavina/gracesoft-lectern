import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const { version } = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf8')) as {
  version: string;
};

// Classic (non-module) script so built decks work from file:// and under a strict CSP.
export default defineConfig({
  define: { __LECTERN_VERSION__: JSON.stringify(version) },
  build: {
    target: 'es2020',
    emptyOutDir: false,
    lib: {
      entry: resolve(__dirname, 'src/boot.ts'),
      name: 'Lectern',
      formats: ['iife'],
      fileName: () => 'lectern.iife.js',
    },
    minify: 'esbuild',
  },
});
