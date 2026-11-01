import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Tests run before build, so workspace deps resolve from source.
const pkgSrc = (pkg: string) =>
  fileURLToPath(new URL(`../${pkg}/src/index.ts`, import.meta.url));

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
  },
  resolve: {
    alias: [
      { find: '@emiljs/contract', replacement: pkgSrc('contract') },
      { find: '@emiljs/core', replacement: pkgSrc('core') },
      { find: '@emiljs/extension', replacement: pkgSrc('extension') },
    ],
  },
});
