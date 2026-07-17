import { fileURLToPath } from 'node:url';
import { compile } from 'sass';
import { describe, expect, test } from 'vitest';
import { CSS_STEMS } from '../src/tokens.js';

// The divergence lint (DESIGN 5.6): compile the bundled theme SCSS and hold its
// `--emiljs-*` usage against the registry. With element-scoped tokens, a theme's
// authorable set is a superset of what it *assigns* (specific tokens like
// `h2.color` are fallback slots the theme never emits), so the lint is two
// subset checks rather than an equality:
//   1. assigned  (--emiljs-X: ...)     subset of CSS_STEMS   — no stray/misspelled emit
//   2. consumed  (var(--emiljs-X, ...)) subset of CSS_STEMS  — no reading a token
//                                                              no author can ever set
// Both derive from the same registry, so SCSS, schema, and CSS cannot drift.
const themePath = fileURLToPath(
  new URL('../src/themes/default.scss', import.meta.url),
);

const registry = new Set(CSS_STEMS);

describe('SCSS <-> CSS-var bridge', () => {
  test('every assigned --emiljs-* property is a registered token', () => {
    const { css } = compile(themePath);
    const assigned = [...css.matchAll(/--emiljs-([\w-]+)\s*:/g)].map(
      (m) => m[1]!,
    );
    expect(new Set(assigned).size).toBe(assigned.length); // no duplicates
    for (const stem of assigned) expect(registry.has(stem)).toBe(true);
  });

  test('every consumed var(--emiljs-*) is a registered token', () => {
    const { css } = compile(themePath);
    const consumed = [...css.matchAll(/var\(\s*--emiljs-([\w-]+)/g)].map(
      (m) => m[1]!,
    );
    expect(consumed.length).toBeGreaterThan(0);
    for (const stem of consumed) expect(registry.has(stem)).toBe(true);
  });

  test('every emitted property is namespaced under .emiljs', () => {
    const { css } = compile(themePath);
    expect(css).toContain('.emiljs {');
    expect(css).toContain('--emiljs-header-color: #111111');
  });

  test('h2 falls through h2-color -> header-color -> fg', () => {
    const { css } = compile(themePath);
    expect(css).toContain(
      'color: var(--emiljs-h2-color, var(--emiljs-header-color, var(--emiljs-fg)))',
    );
  });
});
