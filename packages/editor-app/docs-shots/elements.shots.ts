import { test } from '@playwright/test';
import {
  annotate,
  canvasSlide,
  centerOf,
  clearAnnotations,
  goToSlide,
  openEditor,
  shot,
} from './lib.js';

// Adding and arranging elements (elements.qmd).

test('add-element-menu', async ({ page }) => {
  await openEditor(page);
  await goToSlide(page, 2);
  await page.getByRole('button', { name: 'Add element', exact: true }).click();
  await shot(page, 'add-element-menu', {
    clip: { x: 1100, y: 0, width: 340, height: 290 },
  });
});

// A selected picture shows the image controls in the middle of the bar.
test('image-toolbar', async ({ page }) => {
  await openEditor(page);
  await goToSlide(page, 2);
  const c = await centerOf(canvasSlide(page).locator('img'));
  await page.mouse.click(c.x, c.y);
  const bar = page.locator('.ed-menubar-context');
  const toolbar = bar.getByRole('toolbar', { name: 'Image formatting' });
  await annotate(
    page,
    [
      {
        n: 1,
        target: toolbar.getByRole('button', { name: 'Replace image' }),
        anchor: 'top-right',
      },
      {
        n: 2,
        target: toolbar.getByRole('textbox', { name: 'Alt text' }),
        anchor: 'top-right',
      },
      {
        n: 3,
        target: toolbar.getByRole('slider', { name: 'Opacity' }),
        anchor: 'top-right',
      },
      {
        n: 4,
        target: toolbar.getByRole('button', { name: 'Flip horizontal' }),
        anchor: 'top-right',
      },
      {
        n: 5,
        target: toolbar.getByRole('button', { name: 'Crop' }),
        anchor: 'top-right',
      },
    ],
    { size: 20 },
  );
  await shot(page, 'image-toolbar', { of: bar, pad: 10 });
  await clearAnnotations(page);
});

// Selecting a column (a second click on the selected Columns block) shows its splitter.
test('columns-selected', async ({ page }) => {
  await openEditor(page);
  await goToSlide(page, 3);
  const c = await centerOf(canvasSlide(page).locator('.column').first());
  await page.mouse.click(c.x, c.y);
  await page.mouse.click(c.x, c.y);
  await shot(page, 'columns-selected', {
    clip: { x: 0, y: 0, width: 1440, height: 760 },
  });
});
