import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

// Static guards on the baseline CSS. The full visual acceptance (letterbox
// scale-not-reflow at 400px vs 4000px, one-slide-per-page print, axe-clean) is
// exercised with Playwright in Phase D; these assert the load-bearing rules are
// present so a regression is caught cheaply.
const css = readFileSync(
  fileURLToPath(new URL('../src/base.css', import.meta.url)),
  'utf8',
);

describe('base.css substrate', () => {
  test('outer slide box sized to the scaled footprint (occupies flow space)', () => {
    // `.slide` itself is sized to the fit-to-viewport scale, not the fixed
    // basis, so it occupies exactly its visual footprint in normal flow
    // (scroll-mode stacking/centering, DESIGN 5.2).
    expect(css).toMatch(/--emiljs-basis:/);
    expect(css).toMatch(
      /\.emiljs \.slide \{[^}]*width:\s*calc\(var\(--emiljs-basis\)\s*\*\s*var\(--emiljs-scale/,
    );
    expect(css).toMatch(/--emiljs-scale:\s*min\(/);
  });

  test('content surface is laid out at the fixed basis and transform-scaled, with container-query context', () => {
    // `.emiljs-surface` is laid out ONCE at the fixed basis and geometrically
    // scaled with `transform: scale` (not `zoom`, and not font-scaled), so
    // text never re-hints at a different effective size and never reflows on
    // resize (DESIGN 5.2, non-negotiable; issue #231).
    expect(css).toMatch(
      /\.emiljs-surface\s*\{[^}]*width:\s*var\(--emiljs-basis\)/,
    );
    expect(css).toMatch(
      /\.emiljs-surface\s*\{[^}]*height:\s*calc\(var\(--emiljs-basis\)\s*\/\s*var\(--emiljs-aspect\)/,
    );
    expect(css).toMatch(
      /\.emiljs-surface\s*\{[^}]*transform:\s*scale\(var\(--emiljs-scale/,
    );
    expect(css).not.toMatch(/zoom:\s*min\(/);
    expect(css).toMatch(/\.emiljs-surface\s*\{[^}]*container-type:\s*size/);
  });

  test('hard bounding box clips overflow', () => {
    expect(css).toMatch(/overflow:\s*clip/);
  });

  // Regression: `.emiljs-surface` establishes the container-query context
  // (`container-type: size`, asserted above), so it can never size itself
  // with `cqw`/`cqh`/`cqi`/`cqb` — a container can't query its own
  // containment context, so the unit silently falls back to the viewport
  // instead of the fixed `--emiljs-basis` canvas, making text grow with the
  // window instead of staying fixed and geometrically scaled (DESIGN 5.2).
  test('surface never sizes itself with container-query units', () => {
    const selfSizedByContainerQuery =
      /\.emiljs-surface\s*\{[^}]*\d(?:\.\d+)?(cqw|cqh|cqi|cqb)\b/;
    expect(selfSizedByContainerQuery.test(css)).toBe(false);
  });

  test('per-slide background paints via --slide-bg', () => {
    expect(css).toContain('--slide-bg');
  });

  // Regression (issue #76, SPEC A3): the override must use `background-image`,
  // not the `background` shorthand, so it never resets `background-color`/
  // `-position`/`-size`/`-repeat` to their initial values, silently
  // discarding whatever a theme painted underneath.
  test('per-slide background only ever sets background-image, never the shorthand', () => {
    const rule = /\[style\*=['"]--slide-bg['"]\]\s*\{([^}]*)\}/.exec(css)?.[1];
    expect(rule).toBeTruthy();
    expect(rule).toContain('background-image: var(--slide-bg)');
    expect(rule).not.toMatch(/^\s*background:/m);
  });

  // Issue #331: framing converts the unitless slide-percent position to
  // lengths via the scaled basis, and never touches the shorthand either.
  test('background framing sets position/size/repeat longhands only', () => {
    const size = /\[style\*=['"]--slide-bg-size['"]\]\s*\{([^}]*)\}/.exec(
      css,
    )?.[1];
    expect(size).toContain('background-size: var(--slide-bg-size)');
    expect(size).toContain('background-repeat: no-repeat');
    const pos = /\[style\*=['"]--slide-bg-x['"]\]\s*\{([^}]*)\}/.exec(css)?.[1];
    expect(pos).toContain('var(--slide-bg-x)');
    expect(pos).toContain('var(--slide-bg-y)');
    expect(pos).not.toMatch(/^\s*background:/m);
  });

  test('three render modes off one DOM', () => {
    expect(css).toContain("[data-mode='scroll']");
    expect(css).toContain("[data-mode='deck']");
    expect(css).toContain('@media print');
    expect(css).toMatch(/break-after:\s*page/);
    expect(css).toContain('scroll-snap-type');
  });

  test('print page is sized to the deck aspect ratio, not Letter', () => {
    expect(css).toMatch(/@page\s*\{[^}]*size:\s*13\.333in\s+7\.5in/s);
  });

  test('accessibility wedge defaults', () => {
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain('prefers-color-scheme: dark');
  });

  // Regression (issue #75, SPEC A22): deck mode must hide non-current slides
  // without ever asserting a display value for the *shown* one, or a theme's
  // own `display` (e.g. a bundled `statement`-variant `display: grid`) loses
  // to core regardless of specificity/!important. The old shape asserted both
  // `.slide { display: none }` and a `:first-of-type`/`[data-emiljs-current]`
  // "show" rule; only the hide direction may remain.
  test('deck mode only ever hides; it never asserts a display for the shown slide', () => {
    const deckModeRules = [
      ...css.matchAll(/\.emiljs\[data-mode=['"]deck['"]\][^{]*\{([^}]*)\}/g),
    ].map((m) => m[0]);
    expect(deckModeRules.length).toBeGreaterThan(0);
    const slideRules = deckModeRules.filter((r) => r.includes('.slide'));
    for (const rule of slideRules) {
      const values = [...rule.matchAll(/display:\s*([a-z-]+)/g)].map(
        (m) => m[1],
      );
      expect(values).toEqual(['none']);
    }
    // The hide rule is keyed off the marker's *absence*, not `:first-of-type`.
    expect(css).toContain(':not([data-emiljs-current])');
    expect(css).not.toMatch(/:first-of-type\s*\{[^}]*display:\s*block/);
  });
});
