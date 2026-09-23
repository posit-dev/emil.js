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
});
