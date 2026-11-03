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

// The window tour (index.qmd, window.qmd): every region of the editor, numbered.
test('window-tour', async ({ page }) => {
  await openEditor(page);
  await annotate(page, [
    { n: 1, target: page.locator('.ed-menubar-left'), anchor: 'top-right' },
    { n: 2, target: page.locator('.ed-menubar-context') },
    { n: 3, target: page.locator('.ed-menubar-right') },
    { n: 4, target: page.locator('.sidebar-tablist'), anchor: 'top-right' },
    {
      n: 5,
      target: page.locator('.filmstrip-thumb').first(),
      anchor: 'bottom-right',
    },
    { n: 6, target: canvasSlide(page), outline: false },
    { n: 7, target: page.getByRole('group', { name: 'Zoom' }) },
    { n: 8, target: page.getByText('Speaker notes', { exact: true }) },
  ]);
  await shot(page, 'window-tour');
  await clearAnnotations(page);
});

// A block selected on the canvas, with its handles.
test('selected-block', async ({ page }) => {
  await openEditor(page);
  await goToSlide(page, 2);
  const picture = canvasSlide(page).locator('img');
  const { x, y } = await centerOf(picture);
  await page.mouse.click(x, y);
  await shot(page, 'selected-block', { of: canvasSlide(page), pad: 24 });
});

// The top bar while a text block is being edited, which fills its middle section.
test('top-bar', async ({ page }) => {
  await openEditor(page);
  await goToSlide(page, 2);
  const heading = canvasSlide(page).locator('h2');
  const { x, y } = await centerOf(heading);
  await page.mouse.click(x, y);
  await page.mouse.dblclick(x, y);
  const bar = page.getByRole('group', { name: 'Editor toolbar' });
  await annotate(page, [
    { n: 1, target: page.locator('.ed-menubar-left'), anchor: 'top-right' },
    { n: 2, target: page.locator('.ed-menubar-context') },
    { n: 3, target: page.locator('.ed-menubar-right') },
  ]);
  await shot(page, 'top-bar', { of: bar, pad: 8 });
  await clearAnnotations(page);
});

// The editor with its dark appearance (window.qmd, "Appearance"). The images are
// of the light UI otherwise; the preference is seeded before the app loads.
test('dark-mode', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('emiljs-editor:appearance', '"dark"'),
  );
  await openEditor(page);
  await goToSlide(page, 2);
  await shot(page, 'dark-mode');
});
