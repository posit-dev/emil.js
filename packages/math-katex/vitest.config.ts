import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
  },
  resolve: {
    alias: [
      {
        find: '@emiljs/core',
        replacement: fileURLToPath(
          new URL('../core/src/index.ts', import.meta.url),
        ),
      },
    ],
  },
});
