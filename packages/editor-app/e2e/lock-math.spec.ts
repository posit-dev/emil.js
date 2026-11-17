import { expect, test } from '@playwright/test';
import { waitForDeckReady } from './ready.js';

// Issue #556: locking a display equation in the real editor must leave both
// equations drawn as math. It used to write `$$ {locked=true}`, which paired
// the closing `$$` with the next equation's opening one and drew raw text.
test('locking a display equation keeps both equations rendering as math', async ({
  page,
}) => {
  await page.goto('/');
  await waitForDeckReady(page);

  // Find the slide with two display equations by looking at its blocks.
  const thumbs = page.locator('.filmstrip-thumb');
  const count = await thumbs.count();
  const current = page.locator('section[data-emiljs-current]').first();
  let found = false;
  for (let i = 0; i < count && !found; i++) {
    await page.getByRole('tab', { name: 'Slides' }).click();
    await thumbs.nth(i).click();
    await page.getByRole('tab', { name: 'Elements' }).click();
    found = (await current.locator('math[display="block"]').count()) === 2;
  }
  expect(found).toBe(true);

  await page.getByRole('button', { name: 'Lock math block' }).first().click();

  await expect(
    page.locator('.element-list-row-lock[aria-pressed="true"]'),
  ).toHaveCount(1);
  await expect(current.locator('math[display="block"]')).toHaveCount(2);
  await expect(current).not.toContainText('$$');
  // The locked equation is still listed as Math, not as raw HTML.
  await expect(
    page.locator('.element-list-row-type', { hasText: 'Math' }),
  ).toHaveCount(2);
  await expect(
    page.locator('.element-list-row-type', { hasText: 'HTML' }),
  ).toHaveCount(0);
});
