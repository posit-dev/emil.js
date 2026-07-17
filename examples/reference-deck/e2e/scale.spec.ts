import { expect, test } from '@playwright/test';
import { artifactUrl } from './support.js';

// Gate D3b: the canvas scales uniformly and never reflows. An element's
// position and size relative to the slide box must be identical at 400px and
// 4000px viewport widths (DESIGN 5.2).
test('canvas scales uniformly without reflow', async ({ page }) => {
  await page.goto(artifactUrl('scroll'));

  async function relativeGeometry() {
    return page.evaluate(() => {
      const slide = document.querySelector('.slide')!;
      const heading = slide.querySelector('h1')!;
      const s = slide.getBoundingClientRect();
      const h = heading.getBoundingClientRect();
      return {
        left: (h.left - s.left) / s.width,
        top: (h.top - s.top) / s.height,
        width: h.width / s.width,
      };
    });
  }

  await page.setViewportSize({ width: 400, height: 225 });
  const small = await relativeGeometry();

  await page.setViewportSize({ width: 4000, height: 2250 });
  const large = await relativeGeometry();

  expect(large.left).toBeCloseTo(small.left, 2);
  expect(large.top).toBeCloseTo(small.top, 2);
  expect(large.width).toBeCloseTo(small.width, 2);
});

// Regression: the slide's own root font/padding must scale with the slide box,
// not the viewport, even when the viewport aspect ratio does NOT match the
// deck's (letterbox/pillarbox). The earlier gate only resized between two 16:9
// viewports, where the slide fills the viewport width and viewport-relative
// units happen to coincide with slide-relative ones; a `cqw` root font on the
// slide (which resolves against the viewport, not the slide) reflows here.
test('deck canvas scales with the slide, not the viewport, across aspect ratios', async ({
  page,
}) => {
  await page.goto(artifactUrl('deck'));

  async function relativeGeometry() {
    return page.evaluate(() => {
      const slide = document.querySelector('.slide')!;
      const heading = slide.querySelector('h1')!;
      const s = slide.getBoundingClientRect();
      const h = heading.getBoundingClientRect();
      return {
        left: (h.left - s.left) / s.width,
        top: (h.top - s.top) / s.height,
        width: h.width / s.width,
      };
    });
  }

  // Wide viewport: slide is letterboxed (width limited by height * aspect),
  // so slide width is far smaller than viewport width.
  await page.setViewportSize({ width: 1600, height: 400 });
  const wide = await relativeGeometry();

  // Tall viewport: slide fills the width (pillarboxed), slide width == viewport.
  await page.setViewportSize({ width: 600, height: 1000 });
  const tall = await relativeGeometry();

  expect(wide.left).toBeCloseTo(tall.left, 2);
  expect(wide.top).toBeCloseTo(tall.top, 2);
  expect(wide.width).toBeCloseTo(tall.width, 2);
});

// Regression: characters must not reflow. Scaling `font-size` keeps proportions
// but glyph hinting rounds advance widths differently per size, so a wrapping
// paragraph breaks at different points as the box scales (visible "character
// reflow"). The Stable Canvas lays out once at a fixed basis and geometrically
// zooms, so line-break positions are identical at every viewport size. We assert
// the wrap points of a multi-line paragraph drift < 0.5% of slide width.
test('text does not reflow: line-break positions are stable across sizes', async ({
  page,
}) => {
  await page.goto(artifactUrl('scroll'));

  async function wrapRights() {
    return page.evaluate(() => {
      const p = [...document.querySelectorAll('.slide p')].find((el) =>
        el.textContent!.includes('setext h2'),
      )!;
      const s = p.closest('.slide')!.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(p);
      // Right edge of each rendered text run, relative to slide width. These are
      // the wrap points; if text reflows, they move between sizes.
      return [...range.getClientRects()].map(
        (rc) => (rc.right - s.left) / s.width,
      );
    });
  }

  await page.setViewportSize({ width: 1920, height: 1080 });
  const big = await wrapRights();

  await page.setViewportSize({ width: 640, height: 360 });
  const small = await wrapRights();

  expect(small.length).toBe(big.length);
  const maxDrift = Math.max(...big.map((r, i) => Math.abs(r - small[i])));
  expect(maxDrift).toBeLessThan(0.005);
});
