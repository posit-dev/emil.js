import { test } from '@playwright/test';
import {
  MOD,
  canvasSlide,
  centerOf,
  dragAndHold,
  goToSlide,
  openEditor,
  shot,
} from './lib.js';

// Zoom, rulers, grid and guides (alignment.qmd).

test('rulers-grid', async ({ page }) => {
  await openEditor(page);
  await goToSlide(page, 2);
  await page.keyboard.press(`${MOD}+.`);
  await page.keyboard.press(`${MOD}+'`);
  await shot(page, 'rulers-grid', { of: canvasSlide(page), pad: 40 });
});

// Dragging from the top ruler onto the slide pulls out a horizontal guide.
test('guide-drag', async ({ page }) => {
  await openEditor(page);
  await goToSlide(page, 2);
  await page.keyboard.press(`${MOD}+.`);
  const ruler = await centerOf(page.locator('[data-emiljs-ruler="x"]'));
  const slide = (await canvasSlide(page).boundingBox())!;
  await dragAndHold(
    page,
    { x: slide.x + slide.width * 0.4, y: ruler.y },
    { x: slide.x + slide.width * 0.4, y: slide.y + slide.height * 0.3 },
    {},
    () => shot(page, 'guide-drag', { of: canvasSlide(page), pad: 40 }),
  );
});

test('zoomed-out', async ({ page }) => {
  await openEditor(page);
  await goToSlide(page, 2);
  await page.getByRole('slider', { name: 'Zoom level' }).fill('50');
  await shot(page, 'zoomed-out', {
    clip: { x: 162, y: 70, width: 1278, height: 830 },
  });
});
