import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
  },
  resolve: {
    alias: {
      // Resolve the workspace dependency from source in tests, so `pnpm test`
      // does not require @emiljs/contract to be built first. The published
      // build (tsup) keeps @emiljs/contract external and resolves it from dist
      // at the consumer.
      '@emiljs/contract': fileURLToPath(
        new URL('../contract/src/index.ts', import.meta.url),
      ),
    },
  },
});
