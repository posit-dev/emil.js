/**
 * The CSS `<Deck>` injects (src/generated/themeCss.ts) is a generated copy of
 * the sibling packages' CSS. A stale copy silently drops rules: the editor
 * rendered a slide's `bg-image` token (SPEC A38) as `none` because the built
 * `dist` embedded a base.css from before that rule landed.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import {
  BUNDLED_THEME_CSS,
  CORE_BASE_CSS,
  THEMES_DEFAULT_CSS,
  THEMES_RULES_CSS,
  VOCABULARY_CSS,
} from '../src/generated/themeCss.js';

const path = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));
const read = (rel: string) => readFileSync(path(rel), 'utf8');

describe('generated theme CSS matches its sources', () => {
  test.each([
    ['CORE_BASE_CSS', CORE_BASE_CSS, '../../core/src/base.css'],
    ['THEMES_RULES_CSS', THEMES_RULES_CSS, '../../themes/src/base/rules.css'],
    [
      'THEMES_DEFAULT_CSS',
      THEMES_DEFAULT_CSS,
      '../../themes/src/themes/default.css',
    ],
    ['VOCABULARY_CSS', VOCABULARY_CSS, '../../themes/src/vocabulary.css'],
  ])('%s', (_name, embedded, source) => {
    expect(embedded).toBe(read(source));
  });

  test.each([
    'default',
    'dark',
    'editorial',
    'solarized-dark',
    'solarized-light',
    'nord',
    'catppuccin-latte',
    'catppuccin-mocha',
  ])('BUNDLED_THEME_CSS embeds the %s theme file', (name) => {
    expect(BUNDLED_THEME_CSS[name]).toBe(
      read(`../../themes/src/themes/${name}.css`),
    );
  });
  test.each(['default', 'dark', 'editorial', 'dracula'])(
    'BUNDLED_THEME_CSS embeds the %s theme file',
    (name) => {
      expect(BUNDLED_THEME_CSS[name]).toBe(
        read(`../../themes/src/themes/${name}.css`),
      );
    },
  );

  test('base CSS paints the bg-image token and the per-slide background', () => {
    expect(CORE_BASE_CSS).toContain('background-image: var(--emiljs-bg-image)');
    expect(CORE_BASE_CSS).toContain('background-image: var(--slide-bg)');
  });
});

// The editor imports the built bundle, so a `dist` older than the generated
// file reproduces the bug above. Runs only where `dist` exists (the post-build
// gates job), like the other built-output tests (CONVENTIONS.md).
describe.skipIf(!existsSync(path('../dist/index.js')))('built bundle', () => {
  test('embeds the bg-image rule', () => {
    expect(read('../dist/index.js')).toContain(
      'background-image: var(--emiljs-bg-image)',
    );
  });
});
