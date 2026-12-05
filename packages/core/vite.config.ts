import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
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
