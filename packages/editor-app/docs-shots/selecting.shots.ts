import { test } from '@playwright/test';
import {
  annotate,
  canvasSlide,
  centerOf,
  clearAnnotations,
  dragAndHold,
  goToSlide,
  openEditor,
  shot,
} from './lib.js';

// Slide 2 ("Why walk?") has a heading, a list and a picture; the shots below
// select, move and arrange those.

test('marquee-select', async ({ page }) => {
  await openEditor(page);
  await goToSlide(page, 2);
  const slide = (await canvasSlide(page).boundingBox())!;
  const from = { x: slide.x + 40, y: slide.y + slide.height - 60 };
  const to = { x: slide.x + slide.width * 0.62, y: slide.y + 230 };
  await dragAndHold(page, from, to, {}, () =>
    shot(page, 'marquee-select', { of: canvasSlide(page), pad: 16 }),
  );
});

test('multi-selection', async ({ page }) => {
  await openEditor(page);
  await goToSlide(page, 2);
  const slide = (await canvasSlide(page).boundingBox())!;
  const from = { x: slide.x + 40, y: slide.y + slide.height - 60 };
  const to = { x: slide.x + slide.width * 0.95, y: slide.y + 150 };
  await dragAndHold(page, from, to, {}, async () => {});
  await shot(page, 'multi-selection', { of: canvasSlide(page), pad: 16 });
});

test('move-smart-guides', async ({ page }) => {
  await openEditor(page);
  await goToSlide(page, 2);
  const picture = canvasSlide(page).locator('img');
  const c = await centerOf(picture);
  await page.mouse.click(c.x, c.y);
  await dragAndHold(page, c, { x: c.x - 120, y: c.y }, {}, () =>
    shot(page, 'move-smart-guides', { of: canvasSlide(page), pad: 16 }),
  );
});

test('elements-tab', async ({ page }) => {
  await openEditor(page);
  await goToSlide(page, 2);
  // The sidebar's right edge drags wider, which the default width needs for the row labels.
  const edge = await page
    .getByRole('separator', { name: 'Resize sidebar' })
    .boundingBox();
  await page.mouse.move(edge!.x + edge!.width / 2, 500);
  await page.mouse.down();
  await page.mouse.move(edge!.x + 200, 500, { steps: 8 });
  await page.mouse.up();
  await page.getByRole('tab', { name: 'Elements' }).click();
  const picture = canvasSlide(page).locator('img');
  const c = await centerOf(picture);
  await page.mouse.click(c.x, c.y);
  // Speaker notes and empty step gates keep a hidden row, so only visible ones count.
  const rows = page.locator('.element-list-row-wrap:not([hidden])');
  await rows.last().hover();
  await shot(page, 'elements-tab', {
    of: [page.locator('.sidebar-tablist'), rows.first(), rows.last()],
    pad: 12,
  });
});

test('context-menu', async ({ page }) => {
  await openEditor(page);
  await goToSlide(page, 2);
  const picture = canvasSlide(page).locator('img');
  const c = await centerOf(picture);
  await page.mouse.click(c.x, c.y, { button: 'right' });
  await shot(page, 'context-menu', { of: canvasSlide(page), pad: 16 });
});
