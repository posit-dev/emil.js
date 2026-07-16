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
