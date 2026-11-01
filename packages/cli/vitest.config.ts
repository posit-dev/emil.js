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
      { find: '@emiljs/extension', replacement: pkgSrc('extension') },
      { find: '@emiljs/math-katex', replacement: pkgSrc('math-katex') },
      {
        find: '@emiljs/highlight-shiki/embedded',
        replacement: pkgSrc('highlight-shiki', 'embedded.ts'),
      },
      {
        find: '@emiljs/highlight-shiki',
        replacement: pkgSrc('highlight-shiki'),
      },
      { find: '@emiljs/runtime', replacement: pkgSrc('runtime') },
      // Bare specifier only; the `@emiljs/themes/themes/*.css` subpath must hit
      // the real package (built dist) via import.meta.resolve, so don't alias it.
      { find: /^@emiljs\/themes$/, replacement: pkgSrc('themes') },
    ],
  },
});
