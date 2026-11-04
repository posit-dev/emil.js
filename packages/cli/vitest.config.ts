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
      { find: '@emiljs/ext-katex', replacement: pkgSrc('ext-katex') },
      {
        find: '@emiljs/ext-graphviz',
        replacement: pkgSrc('ext-graphviz'),
      },
      {
        find: '@emiljs/ext-shiki/setting',
        replacement: pkgSrc('ext-shiki', 'setting.ts'),
      },
      {
        find: '@emiljs/ext-shiki/embedded',
        replacement: pkgSrc('ext-shiki', 'embedded.ts'),
      },
      {
        find: '@emiljs/ext-shiki',
        replacement: pkgSrc('ext-shiki'),
      },
      {
        find: '@emiljs/runtime/overflow',
        replacement: pkgSrc('runtime', 'overflow.ts'),
      },
      { find: '@emiljs/runtime', replacement: pkgSrc('runtime') },
      {
        find: '@emiljs/themes/lint',
        replacement: pkgSrc('themes', 'lint.ts'),
      },
      // Bare specifier only; the `@emiljs/themes/themes/*.css` subpath must hit
      // the real package (built dist) via import.meta.resolve, so don't alias it.
      { find: /^@emiljs\/themes$/, replacement: pkgSrc('themes') },
    ],
  },
});
