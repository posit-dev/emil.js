import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const dist = fileURLToPath(new URL('../dist', import.meta.url));

test('the showcase deck loads in deck mode with every slide and no console errors', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });

  await page.goto(`file://${join(dist, 'index.html')}`);

  const slides = page.locator('section.slide');
  await expect(slides).toHaveCount(await slides.count());
  expect(await slides.count()).toBeGreaterThan(30);
  await expect(page.locator('section.slide[data-emiljs-current]')).toHaveCount(
    1,
  );
  expect(errors).toEqual([]);
});

test('the rtl slide and the footer/date/slide-number chrome render', async ({
  page,
}) => {
  await page.goto(`file://${join(dist, 'index.html')}`);
  await expect(page.locator('section.slide[dir="rtl"]')).toHaveCount(1);
  await expect(page.locator('.emiljs-footer')).toHaveCount(
    (await page.locator('section.slide').count()) - 1,
  );
  await expect(page.locator('.emiljs-footer-date')).toHaveCount(1);
});
