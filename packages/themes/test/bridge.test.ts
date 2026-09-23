import { fileURLToPath } from 'node:url';
import { compile } from 'sass';
import { describe, expect, test } from 'vitest';
import { RESERVED_VARS, TOKENS } from '../src/tokens.js';

// The divergence lint (DESIGN 5.6): compile every bundled theme SCSS and hold
// its `--emiljs-*` usage against the registry. With element-scoped tokens, a
// theme's authorable set is a superset of what it *assigns* (specific tokens
// like `h2-color` are fallback slots the theme never emits), so the lint is two
// subset checks rather than an equality:
//   1. assigned  (--emiljs-X: ...)     subset of TOKENS   — no stray/misspelled emit
//   2. consumed  (var(--emiljs-X, ...)) subset of TOKENS + RESERVED_VARS —
//      no reading a token no author can ever set, except core-owned geometry
//      (`basis`, `aspect`) a theme may read to stay proportional to it
// Both derive from the same registry, so SCSS, schema, and CSS cannot drift.
// All bundled themes share one body (`_theme.scss`), so each configures the same
// vocabulary; compiling every theme guards against a palette override that
// introduces a stray property.
const themeNames = ['default', 'dark', 'editorial'] as const;
const themeCss = (name: string) =>
  compile(fileURLToPath(new URL(`../src/themes/${name}.scss`, import.meta.url)))
    .css;

const registry = new Set(TOKENS);
const readable = new Set([...TOKENS, ...RESERVED_VARS]);

describe('SCSS <-> CSS-var bridge', () => {
  test.each(themeNames)(
    '%s: every assigned --emiljs-* property is a registered token',
    (name) => {
      const css = themeCss(name);
      const assigned = [...css.matchAll(/--emiljs-([\w-]+)\s*:/g)].map(
        (m) => m[1]!,
      );
      expect(new Set(assigned).size).toBe(assigned.length); // no duplicates
      for (const stem of assigned) expect(registry.has(stem)).toBe(true);
    },
  );

  test.each(themeNames)(
    '%s: every consumed var(--emiljs-*) is a registered token',
    (name) => {
      const css = themeCss(name);
      const consumed = [...css.matchAll(/var\(\s*--emiljs-([\w-]+)/g)].map(
        (m) => m[1]!,
      );
      expect(consumed.length).toBeGreaterThan(0);
      for (const stem of consumed) expect(readable.has(stem)).toBe(true);
    },
  );

  test.each(themeNames)(
    '%s: every emitted property is under .emiljs',
    (name) => {
      expect(themeCss(name)).toContain('.emiljs {');
    },
  );

  // A theme restyles the canvas and margin but is upstream-bounded by core's
  // hard bounding box (DESIGN 5.2): it must never reposition the `.slide` box or
  // reopen its `overflow: clip`, or content could escape. Assert no theme touches
  // the box's geometry/overflow/position.
  test.each(themeNames)('%s: cannot let content escape the box', (name) => {
    const css = themeCss(name);
    const escapeProps =
      /\.emiljs\s+\.slide\s*\{[^}]*(?<![-\w])(overflow|position|width|height|inset|top|left|right|bottom|zoom|transform)\s*:/;
    expect(escapeProps.test(css)).toBe(false);
    expect(css).not.toContain('overflow: visible');
  });

  // Regression: `.emiljs .slide` establishes the container-query context
  // (`container-type: size` in base.css), so it can never size itself with
  // `cqw`/`cqh`/`cqi`/`cqb` — a container can't query its own containment
  // context, so the unit silently falls back to the viewport instead of the
  // fixed `--emiljs-basis` canvas, growing text with the window instead of
  // keeping it fixed (the bug this guards against). The unit doesn't
  // literally appear in the `.emiljs .slide { ... }` block itself (that
  // block only reads `var(--emiljs-<token>)`) — it hides behind the token's
  // *assignment* on `.emiljs`, so resolve each token consumed by `.slide`
  // back to its assigned value before checking for cq units.
  test.each(themeNames)(
    '%s: no token the slide box consumes resolves to a container-query unit',
    (name) => {
      const css = themeCss(name);
      const slideBlock = /\.emiljs\s+\.slide\s*\{([^}]*)\}/.exec(css)?.[1];
      expect(slideBlock).toBeTruthy();
      const consumedBySlide = [
        ...slideBlock!.matchAll(/var\(\s*--emiljs-([\w-]+)/g),
      ].map((m) => m[1]!);
      expect(consumedBySlide.length).toBeGreaterThan(0);
      for (const stem of consumedBySlide) {
        const assigned = new RegExp(`--emiljs-${stem}:\\s*([^;]+);`).exec(
          css,
        )?.[1];
        expect(assigned).toBeTruthy();
        expect(assigned).not.toMatch(/cq[whib](?![a-z])/);
      }
    },
  );

  test('default emits the light palette and the h2 fall-through chain', () => {
    const css = themeCss('default');
    expect(css).toContain('--emiljs-header-color: #111111');
    expect(css).toContain(
      'color: var(--emiljs-h2-color, var(--emiljs-header-color, var(--emiljs-fg)))',
    );
  });

  // The subset checks above pass even if a theme's `@use with` override were a
  // no-op (they only test that emitted stems are registered, not their values).
  // Assert each theme actually re-points the palette so a broken override can't
  // pass silently: dark inverts bg/fg, editorial swaps in its serif stacks.
  test('dark overrides the palette away from the light default', () => {
    const css = themeCss('dark');
    expect(css).toContain('--emiljs-bg: #14161a');
    expect(css).toContain('--emiljs-fg: #f2f2f2');
    expect(css).not.toContain('--emiljs-bg: #ffffff');
  });

  test('editorial overrides colors and the typography stacks', () => {
    const css = themeCss('editorial');
    expect(css).toContain('--emiljs-bg: #faf9f6');
    expect(css).toContain('--emiljs-header-font-family: Fraunces');
    expect(css).not.toContain('--emiljs-header-font-family: system-ui');
  });
});
