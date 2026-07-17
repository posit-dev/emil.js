import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const contractSrc = (file: string) =>
  fileURLToPath(new URL(`../contract/src/${file}`, import.meta.url));

export default defineConfig({
  test: {
    // The runtime manipulates the DOM the contract emits; unit tests run in a
    // DOM environment. Behavior/a11y (non-US keyboard, reduced-motion, timed)
    // is exercised with Playwright in Phase H.
    environment: 'happy-dom',
    include: ['test/**/*.test.ts'],
  },
  resolve: {
    alias: [
      {
        find: '@emiljs/contract/normalizer',
        replacement: contractSrc('normalizer.ts'),
      },
      { find: '@emiljs/contract', replacement: contractSrc('index.ts') },
    ],
  },
});
