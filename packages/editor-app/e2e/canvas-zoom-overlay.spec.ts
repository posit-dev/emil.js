import { expect, test } from '@playwright/test';
import { waitForDeckReady } from './ready';

// Regression: the canvas overlays (selection boxes, handles, guides, rulers)
// are `position: fixed` and positioned from `getBoundingClientRect()`, i.e.
// in viewport pixels. Pan used to be a CSS `transform` on the viewport layer
// that wraps them, and a transformed ancestor becomes the containing block for
// `position: fixed` descendants, so at any zoom other than 100% (where the
// pan is non-zero) every overlay was shifted by the layer's own origin and
// stopped lining up with its slide. Pan is now a relative offset, which does
// not create a containing block.
test('block overlays stay on their blocks after zooming and panning', async ({
  page,
}) => {
  await page.goto('/');
  await waitForDeckReady(page);

  // Scoped to the canvas: the filmstrip thumbnails render `.slide` nodes too.
  async function overlayOffset() {
    return page.evaluate(() => {
      const layer = document.querySelector(
        '[data-testid="canvas-viewport-layer"]',
      )!;
      const block = layer
        .querySelector('.slide[data-emiljs-current] [data-emiljs-anchor="b0"]')!
        .getBoundingClientRect();
      const overlay = layer
        .querySelector('[aria-label="Position b0"]')!
        .getBoundingClientRect();
      return {
        left: overlay.left - block.left,
        top: overlay.top - block.top,
        width: overlay.width - block.width,
        height: overlay.height - block.height,
      };
    });
  }

  async function expectAligned() {
    await expect
      .poll(async () => {
        const o = await overlayOffset();
        return Math.max(
          Math.abs(o.left),
          Math.abs(o.top),
          Math.abs(o.width),
          Math.abs(o.height),
        );
      })
      .toBeLessThan(2);
  }

  await expectAligned();

  await page.getByRole('slider', { name: 'Zoom level' }).fill('60');
  await expectAligned();

  const canvas = page.getByTestId('canvas-viewport');
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(60, 40);
  await expectAligned();
});
