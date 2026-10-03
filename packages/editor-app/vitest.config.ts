import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const contractSrc = (file: string) =>
  fileURLToPath(new URL(`../contract/src/${file}`, import.meta.url));
const coreSrc = (file: string) =>
  fileURLToPath(new URL(`../core/src/${file}`, import.meta.url));
const runtimeSrc = (file: string) =>
  fileURLToPath(new URL(`../runtime/src/${file}`, import.meta.url));
const reactSrc = (file: string) =>
  fileURLToPath(new URL(`../react/src/${file}`, import.meta.url));
const editorSrc = (file: string) =>
  fileURLToPath(new URL(`../editor/src/${file}`, import.meta.url));
const themesSrc = (file: string) =>
  fileURLToPath(new URL(`../themes/src/${file}`, import.meta.url));

export default defineConfig({
  test: {
    include: ['test/**/*.test.{ts,tsx}'],
    environment: 'happy-dom',
  },
  resolve: {
    // Resolve workspace deps from source in tests (no prior build needed).
    // Subpath entries come first so they win over the bare specifier.
    alias: [
      {
        find: '@emiljs/contract/conformance',
        replacement: contractSrc('conformance.ts'),
      },
      {
        find: '@emiljs/contract/normalizer',
        replacement: contractSrc('normalizer.ts'),
      },
      {
        find: '@emiljs/contract/fixtures',
        replacement: contractSrc('fixtures.ts'),
      },
      { find: '@emiljs/contract', replacement: contractSrc('index.ts') },
      { find: '@emiljs/core', replacement: coreSrc('index.ts') },
      { find: '@emiljs/runtime', replacement: runtimeSrc('index.ts') },
      { find: '@emiljs/react', replacement: reactSrc('index.ts') },
      { find: '@emiljs/editor', replacement: editorSrc('index.ts') },
      {
        find: /^@emiljs\/themes\/themes\/default\.template\.md(\?.*)?$/,
        replacement: themesSrc('themes/default.template.md') + '$1',
      },
      {
        find: /^@emiljs\/themes\/shared\.template\.md(\?.*)?$/,
        replacement: themesSrc('shared.template.md') + '$1',
      },
      { find: '@emiljs/themes', replacement: themesSrc('index.ts') },
    ],
  },
});
