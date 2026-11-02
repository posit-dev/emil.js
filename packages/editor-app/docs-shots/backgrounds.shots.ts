import { test } from '@playwright/test';
import { goToSlide, openEditor, shot } from './lib.js';

// Backgrounds and style (backgrounds.qmd). Slide 6 has an image background.

test('background-menu', async ({ page }) => {
  await openEditor(page);
  await goToSlide(page, 6);
  await page.locator('.ed-menubar summary', { hasText: 'Background' }).click();
  await shot(page, 'background-menu', {
    clip: { x: 330, y: 0, width: 400, height: 200 },
  });
});

test('global-style-menu', async ({ page }) => {
  await openEditor(page);
  await page
    .locator('.ed-menubar summary', { hasText: 'Global style' })
    .click();
  await shot(page, 'global-style-menu', {
    clip: { x: 0, y: 0, width: 420, height: 450 },
  });
});

// "Adjust position and size" puts the background image under direct control.
test('background-framing', async ({ page }) => {
  await openEditor(page);
  await goToSlide(page, 6);
  await page.locator('.ed-menubar summary', { hasText: 'Background' }).click();
  await page.getByRole('button', { name: 'Adjust position and size' }).click();
  await shot(page, 'background-framing', {
    clip: { x: 330, y: 0, width: 960, height: 790 },
  });
});
