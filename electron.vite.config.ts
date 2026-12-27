import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

const src = resolve(import.meta.dirname, 'desktop/src');
const alias = { '@shared': resolve(src, 'shared'), '@': resolve(src, 'renderer/src') };

export default defineConfig({
  main: {
    resolve: { alias },
    // Bundled completely, so the installer needs no node_modules.
    build: {
      externalizeDeps: false,
      outDir: 'out/main',
      lib: { entry: resolve(src, 'main/index.ts') },
    },
  },
  preload: {
    resolve: { alias },
    build: {
      outDir: 'out/preload',
      lib: { entry: resolve(src, 'preload/index.ts'), formats: ['cjs'] },
      // Sandboxed preload scripts must be a single CommonJS file.
      rollupOptions: { output: { entryFileNames: 'index.cjs' } },
    },
  },
  renderer: {
    root: resolve(src, 'renderer'),
    resolve: { alias },
    plugins: [react()],
    worker: { format: 'es' },
    build: {
      outDir: resolve(import.meta.dirname, 'out/renderer'),
      // The content security policy blocks data: URLs, which the audio worklet would become.
      assetsInlineLimit: 0,
      rollupOptions: { input: resolve(src, 'renderer/index.html') },
    },
  },
});
