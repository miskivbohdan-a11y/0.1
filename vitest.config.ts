import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const src = resolve(import.meta.dirname, 'desktop/src');
const shared = {
  resolve: { alias: { '@shared': resolve(src, 'shared'), '@': resolve(src, 'renderer/src') } },
};

export default defineConfig({
  test: {
    projects: [
      { ...shared, test: { name: 'main', include: ['desktop/tests/main/**/*.test.ts'] } },
      {
        ...shared,
        plugins: [react()],
        test: {
          name: 'renderer',
          environment: 'jsdom',
          include: ['desktop/tests/renderer/**/*.test.{ts,tsx}'],
          setupFiles: ['desktop/tests/renderer/setup.ts'],
        },
      },
    ],
  },
});
