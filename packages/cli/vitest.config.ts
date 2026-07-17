import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const pkgSrc = (pkg: string, file = 'index.ts') =>
  fileURLToPath(new URL(`../${pkg}/src/${file}`, import.meta.url));

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
  },
  resolve: {
    alias: [
      { find: '@emiljs/contract', replacement: pkgSrc('contract') },
      { find: '@emiljs/core', replacement: pkgSrc('core') },
      { find: '@emiljs/runtime', replacement: pkgSrc('runtime') },
    ],
  },
});
