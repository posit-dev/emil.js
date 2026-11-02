import { test, type Page } from '@playwright/test';
import {
  annotate,
  canvasSlide,
  centerOf,
  clearAnnotations,
  goToSlide,
  openEditor,
  shot,
} from './lib.js';

/** Start editing the block under `locator` on slide `slide`. */
async function startEditing(page: Page, slide: number, selector: string) {
  await openEditor(page);
  await goToSlide(page, slide);
  const c = await centerOf(canvasSlide(page).locator(selector).first());
  await page.mouse.click(c.x, c.y);
  await page.mouse.dblclick(c.x, c.y);
}

// Editing the list on slide 2 shows the text toolbar in the middle of the bar.
test('text-toolbar', async ({ page }) => {
  await startEditing(page, 2, 'li >> nth=1');
  const bar = page.locator('.ed-menubar-context');
  const named = (name: string) =>
    bar.getByRole('button', { name, exact: true });
  await annotate(
    page,
    [
      {
        n: 1,
        target: bar.getByRole('combobox', { name: 'Block type' }),
        anchor: 'top-right',
      },
      { n: 2, target: named('Bold'), anchor: 'top-right' },
      { n: 3, target: named('Text color'), anchor: 'top-right' },
      { n: 4, target: named('Link'), anchor: 'top-right' },
      { n: 5, target: named('Align left'), anchor: 'top-right' },
      {
        n: 6,
        target: bar.getByRole('spinbutton', { name: 'Font size' }),
        anchor: 'top-right',
      },
      { n: 7, target: named('Indent list item'), anchor: 'top-right' },
    ],
    { size: 20 },
  );
  await shot(page, 'text-toolbar', { of: bar, pad: 10 });
  await clearAnnotations(page);
});

// Editing a table cell swaps the text toolbar for the table's.
test('table-toolbar', async ({ page }) => {
  await startEditing(page, 4, 'td');
  const bar = page.locator('.ed-menubar-context');
  await shot(page, 'table-toolbar', { of: bar, pad: 10 });
});
