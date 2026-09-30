import { expect, test } from '@playwright/test';

// Regression (filmstrip aspect/scale bug): `filmstrip.css` overrides
// `--emiljs-scale` to fit a thumbnail's own container (`cqw`/`cqh`, keyed off
// `.filmstrip-thumb-ref`) instead of core's viewport-relative default
// (`vw`/`dvh`, `base.css`'s `.emiljs .slide`). Both rules have the same
// specificity (0,2,0), so a tie was decided by stylesheet load order rather
// than intent, and the core default silently won -- the thumbnail's slide
// content then scaled with the real app window instead of its own box, so a
// thumbnail could look right at one window size and wrong at another even
// though the thumbnail's own box was always the correct aspect ratio.
// `filmstrip.css` now uses `.filmstrip-thumb-ref .emiljs .slide` (0,3,0),
// which outranks the core rule regardless of load order.
test('filmstrip thumbnail content fills its own box at every app viewport size', async ({
  page,
}) => {
  await page.goto('/');
  await page.waitForSelector('.filmstrip-thumb');

  async function slideFillRatio() {
    return page.evaluate(() => {
      const ref = document.querySelector('.filmstrip-thumb-ref')!;
      const slide = ref.querySelector('.slide')!;
      const r = ref.getBoundingClientRect();
      const s = slide.getBoundingClientRect();
      return { width: s.width / r.width, height: s.height / r.height };
    });
  }

  await page.setViewportSize({ width: 900, height: 700 });
  const small = await slideFillRatio();
  expect(small.width).toBeCloseTo(1, 2);
  expect(small.height).toBeCloseTo(1, 2);

  await page.setViewportSize({ width: 1600, height: 1000 });
  const large = await slideFillRatio();
  expect(large.width).toBeCloseTo(1, 2);
  expect(large.height).toBeCloseTo(1, 2);

  // The real assertion: unlike the viewport-relative default, the fill ratio
  // must not drift between two very differently sized app windows.
  expect(large.width).toBeCloseTo(small.width, 2);
  expect(large.height).toBeCloseTo(small.height, 2);
});
