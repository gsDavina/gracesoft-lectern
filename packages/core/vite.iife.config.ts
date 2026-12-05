import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Classic (non-module) script so built decks work from file:// and under a strict CSP.
export default defineConfig({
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
