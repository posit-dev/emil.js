import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { artifactUrl } from './support.js';

// Gate D2: the static artifact is accessible with zero JS.
test('scroll artifact is axe-core clean', async ({ page }) => {
  await page.goto(artifactUrl('scroll'));
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});
