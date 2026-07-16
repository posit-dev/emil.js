import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const contractSrc = (file: string) =>
  fileURLToPath(new URL(`../contract/src/${file}`, import.meta.url));

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
  },
  resolve: {
    // Resolve the workspace dependency from source in tests, so `pnpm test`
    // does not require @emiljs/contract to be built first. Subpath entries come
    // first so they win over the bare specifier (prefix matching). The
    // published build (tsup) keeps @emiljs/contract external and resolves it
    // from dist at the consumer.
    alias: [
      {
        find: '@emiljs/contract/fixtures',
        replacement: contractSrc('fixtures.ts'),
      },
      {
        find: '@emiljs/contract/conformance',
        replacement: contractSrc('conformance.ts'),
      },
      {
        find: '@emiljs/contract/normalizer',
        replacement: contractSrc('normalizer.ts'),
      },
      { find: '@emiljs/contract', replacement: contractSrc('index.ts') },
    ],
  },
});
