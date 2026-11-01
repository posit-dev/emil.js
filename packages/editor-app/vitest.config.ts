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
    // Never fetch `<link rel="stylesheet">` targets: deckFonts.test.ts adds a
    // provider stylesheet link, and a unit test must not hit the network.
    // Treating the skipped load as a success keeps happy-dom from logging an
    // error for it.
    environmentOptions: {
      happyDOM: {
        settings: {
          disableCSSFileLoading: true,
          handleDisabledFileLoadingAsSuccess: true,
        },
      },
    },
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
      {
        find: '@emiljs/ext-shiki/setting',
        replacement: fileURLToPath(
          new URL('../ext-shiki/src/setting.ts', import.meta.url),
        ),
      },
      {
        find: '@emiljs/extension',
        replacement: fileURLToPath(
          new URL('../extension/src/index.ts', import.meta.url),
        ),
      },
      {
        find: '@emiljs/ext-shiki/embedded',
        replacement: fileURLToPath(
          new URL('../ext-shiki/src/embedded.ts', import.meta.url),
        ),
      },
      {
        find: '@emiljs/ext-graphviz',
        replacement: fileURLToPath(
          new URL('../ext-graphviz/src/index.ts', import.meta.url),
        ),
      },
      {
        find: '@emiljs/ext-katex',
        replacement: fileURLToPath(
          new URL('../ext-katex/src/index.ts', import.meta.url),
        ),
      },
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
