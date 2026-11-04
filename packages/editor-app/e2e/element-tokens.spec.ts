import { expect, test } from '@playwright/test';
import { waitForDeckReady } from './ready.js';

// Issue #19: the per-element tokens appear in Global style as collapsed
// sections, and setting one restyles the slide in a real browser (the unit
// tests in `@emiljs/editor` cover the grid in isolation).
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForDeckReady(page);
});

test('Global style offers a collapsed Headings section whose fields write the token', async ({
  page,
}) => {
  const summary = page
    .locator('.ed-menubar-left summary', { hasText: 'Global style' })
    .first();
  if (!(await summary.isVisible())) {
    await page.getByRole('button', { name: 'More style options' }).click();
  }
  await summary.click();

  const headings = page.locator('details[data-section="headings"]').first();
  await expect(headings).toBeVisible();
  await expect(headings).not.toHaveAttribute('open', '');

  await headings.locator('summary').click();
  await expect(headings).toHaveAttribute('open', '');

  // The field writes the document-scope `style` map, which the live preview
  // puts on the `.emiljs` container as the matching custom property. (The
  // first slide's h1 is a hero title whose size a variant rule fixes, so the
  // computed size is not the right thing to read here.)
  const size = headings.getByLabel('h1-font-size', { exact: true });
  await size.fill('2.5');
  await expect
    .poll(() =>
      page
        .locator('.emiljs')
        .first()
        .evaluate((el) =>
          (el as HTMLElement).style.getPropertyValue('--emiljs-h1-font-size'),
        ),
    )
    .toBe('2.5rem');
});
