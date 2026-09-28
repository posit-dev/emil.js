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
  test('fixed-size canvas scaled by zoom, with container-query context', () => {
    // The canvas is laid out at a fixed basis and geometrically scaled (zoom),
    // not font-scaled, so text never reflows on resize (DESIGN 5.2).
    expect(css).toMatch(/--emiljs-basis:/);
    expect(css).toMatch(/width:\s*var\(--emiljs-basis\)/);
    expect(css).toMatch(
      /height:\s*calc\(var\(--emiljs-basis\)\s*\/\s*var\(--emiljs-aspect\)/,
    );
    expect(css).toMatch(/zoom:\s*min\(/);
    expect(css).toMatch(/container-type:\s*size/);
  });

  test('hard bounding box clips overflow', () => {
    expect(css).toMatch(/overflow:\s*clip/);
  });

  // Regression: `.emiljs .slide` establishes the container-query context
  // (`container-type: size`, asserted above), so it can never size itself
  // with `cqw`/`cqh`/`cqi`/`cqb` — a container can't query its own
  // containment context, so the unit silently falls back to the viewport
  // instead of the fixed `--emiljs-basis` canvas, making text grow with the
  // window instead of staying fixed and geometrically zoomed (DESIGN 5.2).
  test('slide box never sizes itself with container-query units', () => {
    const selfSizedByContainerQuery =
      /\.emiljs\s+\.slide\s*\{[^}]*\d(?:\.\d+)?(cqw|cqh|cqi|cqb)\b/;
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
