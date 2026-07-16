import { expect, test } from '@playwright/test';
import { artifactUrl } from './support.js';

// Gate D4: the accessibility wedge defaults are honored in CSS.
test('prefers-reduced-motion disables smooth scrolling', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(artifactUrl('scroll'));
  const normal = await page.evaluate(
    () => getComputedStyle(document.querySelector('.emiljs')!).scrollBehavior,
  );
  expect(normal).toBe('smooth');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  const reduced = await page.evaluate(
    () => getComputedStyle(document.querySelector('.emiljs')!).scrollBehavior,
  );
  expect(reduced).toBe('auto');
});

test('prefers-color-scheme: dark flips the theme tokens', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(artifactUrl('scroll'));
  const light = await page.evaluate(() =>
    getComputedStyle(document.querySelector('.emiljs')!)
      .getPropertyValue('--emiljs-bg')
      .trim(),
  );
  expect(light).toBe('#ffffff');

  await page.emulateMedia({ colorScheme: 'dark' });
  const dark = await page.evaluate(() =>
    getComputedStyle(document.querySelector('.emiljs')!)
      .getPropertyValue('--emiljs-bg')
      .trim(),
  );
  expect(dark).toBe('#14161a');
});
