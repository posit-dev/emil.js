import { expect, test } from '@playwright/test';

// Regression (issue #126): the filmstrip's right-click menu opened but its
// buttons did nothing in a real browser (jsdom can't reproduce pointer
// capture, stacking, or real event retargeting).
test('right-click menu on a filmstrip thumbnail duplicates and deletes a slide', async ({
  page,
}) => {
  await page.goto('/');
  await page.waitForSelector('.filmstrip-thumb');

  const thumbs = page.locator('.filmstrip-thumb');
  const before = await thumbs.count();

  await thumbs.nth(1).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Duplicate' }).click();
  await expect(thumbs).toHaveCount(before + 1);

  await thumbs.nth(1).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(thumbs).toHaveCount(before);
});
