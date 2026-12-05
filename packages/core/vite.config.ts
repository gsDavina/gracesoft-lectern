import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const { version } = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf8')) as {
  version: string;
};

export default defineConfig({
  define: { __LECTERN_VERSION__: JSON.stringify(version) },
  build: {
    target: 'es2022',
    emptyOutDir: true,
    lib: {
      entry: {
        index: resolve(__dirname, 'src/index.ts'),
        model: resolve(__dirname, 'src/model.ts'),
        crypto: resolve(__dirname, 'src/crypto.ts'),
      },
      formats: ['es'],
    },
    rollupOptions: { external: ['zod', 'yaml', /^node:/] },
    minify: false,
  },
});
