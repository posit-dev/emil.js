import { test } from '@playwright/test';
import {
  canvasSlide,
  centerOf,
  dragAndHold,
  goToSlide,
  openEditor,
  shot,
} from './lib.js';
import type { Page } from '@playwright/test';

// Resizing and rotating the picture on slide 2, captured while the drag is
// still going so the live box and its handles show.

async function selectPicture(page: Page) {
  await openEditor(page);
  await goToSlide(page, 2);
  const picture = canvasSlide(page).locator('img');
  const c = await centerOf(picture);
  await page.mouse.click(c.x, c.y);
}

for (const [name, modifiers] of [
  ['resize-image-locked', []],
  ['resize-image-free', ['Shift']],
] as const) {
  test(name, async ({ page }) => {
    await selectPicture(page);
    const handle = page.getByRole('button', { name: /^Resize .* se$/ });
    const from = await centerOf(handle);
    await dragAndHold(
      page,
      from,
      { x: from.x + 130, y: from.y + 10 },
      { modifiers: [...modifiers] },
      () => shot(page, name, { of: canvasSlide(page), pad: 16 }),
    );
  });
}

test('rotate-snap', async ({ page }) => {
  await selectPicture(page);
  const handle = page.getByRole('button', { name: /^Rotate / });
  const from = await centerOf(handle);
  const picture = await centerOf(canvasSlide(page).locator('img'));
  // Swing the handle about the picture's center to roughly 30 degrees.
  const radius = Math.hypot(from.x - picture.x, from.y - picture.y);
  const angle = -Math.PI / 2 + (31 * Math.PI) / 180;
  await dragAndHold(
    page,
    from,
    {
      x: picture.x + radius * Math.cos(angle),
      y: picture.y + radius * Math.sin(angle),
    },
    { modifiers: ['Shift'], steps: 20 },
    () => shot(page, 'rotate-snap', { of: canvasSlide(page), pad: 16 }),
  );
});
