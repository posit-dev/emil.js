import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = (pkg: string, file: string) =>
  fileURLToPath(new URL(`../${pkg}/src/${file}`, import.meta.url));

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
  },
  resolve: {
    // Resolve workspace deps from source in tests so `pnpm test` does not
    // require them to be built first. `@emiljs/core` is an `import type` only
    // dependency (the theme package supplies values; core owns the types).
    alias: [
      { find: '@emiljs/contract', replacement: src('contract', 'index.ts') },
      { find: '@emiljs/core', replacement: src('core', 'index.ts') },
    ],
  },
});
