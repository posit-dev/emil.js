import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Tests run before build, so the runtime resolves from source.
const pkgSrc = (pkg: string, file = 'index.ts') =>
  fileURLToPath(
    new URL(`../../../packages/${pkg}/src/${file}`, import.meta.url),
  );
const runtime = (file: string) => pkgSrc('runtime', file);

export default defineConfig({
  test: { include: ['test/**/*.test.ts'], environment: 'happy-dom' },
  resolve: {
    alias: [
      { find: '@emiljs/contract', replacement: pkgSrc('contract') },
      { find: '@emiljs/core', replacement: pkgSrc('core') },
      { find: '@emiljs/extension', replacement: pkgSrc('extension') },
      { find: '@emiljs/runtime/testing', replacement: runtime('testing.ts') },
      { find: '@emiljs/runtime', replacement: runtime('index.ts') },
    ],
  },
});
