import { test } from '@playwright/test';
import { goToSlide, openEditor, shot } from './lib.js';

// Speaker notes and presenting (notes-and-presenting.qmd).

test('notes-pane', async ({ page }) => {
  await openEditor(page);
  await goToSlide(page, 2);
  await page.getByText('Speaker notes', { exact: true }).click();
  await shot(page, 'notes-pane', {
    clip: { x: 162, y: 70, width: 1278, height: 830 },
  });
});

test('present-mode', async ({ page }) => {
  await openEditor(page);
  await goToSlide(page, 2);
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('button', { name: 'Present', exact: true }).click();
  await page.waitForTimeout(800);
  await shot(page, 'present-mode');
});

// View source shows the deck's Markdown beside the canvas.
test('view-source', async ({ page }) => {
  await openEditor(page);
  await goToSlide(page, 2);
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('button', { name: 'View source' }).click();
  // Close the overflow menu by clicking the dark backdrop above the slide.
  await page.mouse.click(700, 100);
  await shot(page, 'view-source', {
    clip: { x: 162, y: 70, width: 1278, height: 830 },
  });
});
