import { test } from '@playwright/test';
import { MOD, canvasSlide, goToSlide, openEditor, shot } from './lib.js';

// Slides and layouts (slides.qmd).

test('add-layout-picker', async ({ page }) => {
  await openEditor(page);
  await goToSlide(page, 2);
  await page.getByRole('button', { name: 'Add layout', exact: true }).click();
  await shot(page, 'add-layout-picker', {
    clip: { x: 740, y: 0, width: 700, height: 300 },
  });
});

test('filmstrip-menu', async ({ page }) => {
  await openEditor(page);
  await page.locator('.filmstrip-thumb').nth(1).click({ button: 'right' });
  await shot(page, 'filmstrip-menu', {
    clip: { x: 0, y: 90, width: 300, height: 420 },
  });
});

test('class-menu', async ({ page }) => {
  await openEditor(page);
  await goToSlide(page, 2);
  await page.locator('.ed-menubar summary', { hasText: 'Class' }).click();
  await shot(page, 'class-menu', {
    clip: { x: 0, y: 0, width: 700, height: 260 },
  });
});

test('go-to-slide', async ({ page }) => {
  await openEditor(page);
  await page.keyboard.press(`${MOD}+k`);
  await page.keyboard.type('route');
  await shot(page, 'go-to-slide', {
    clip: { x: 330, y: 90, width: 940, height: 650 },
  });
});

test('find-panel', async ({ page }) => {
  await openEditor(page);
  await page.keyboard.press(`${MOD}+f`);
  await page.keyboard.type('walk');
  await shot(page, 'find-panel', {
    clip: { x: 330, y: 0, width: 1110, height: 740 },
  });
});

// A slide made from a layout starts with empty placeholders.
test('placeholders', async ({ page }) => {
  await openEditor(page);
  await goToSlide(page, 2);
  await page.getByRole('button', { name: 'Add layout', exact: true }).click();
  await page.getByRole('gridcell', { name: 'Two Content' }).click();
  await shot(page, 'placeholders', { of: canvasSlide(page), pad: 16 });
});
