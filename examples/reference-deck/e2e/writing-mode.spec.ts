import { expect, test } from '@playwright/test';
import { writingModeUrl } from './support.js';

/**
 * Browser-rendered checks for issue #81's `writing-mode` support: a real
 * browser layout check (computed style + geometry), not just the
 * jsdom/schema-level string fixtures `packages/contract/fixtures` already
 * cover. `deck-writing-mode.md` sets a document-level `vertical-rl` and one
 * slide overriding back to `horizontal-tb`.
 *
 * JS disabled, same reasoning as content-types.spec.ts: this checks static
 * content rendering, not deck-mode navigation.
 */
test.use({ javaScriptEnabled: false });

test('document-level vertical-rl is inherited by the first slide', async ({
  page,
}) => {
  await page.goto(writingModeUrl());
  await expect(page.locator('.emiljs')).toHaveCSS(
    'writing-mode',
    'vertical-rl',
  );
  await expect(page.locator('section.slide').first()).toHaveCSS(
    'writing-mode',
    'vertical-rl',
  );
});

test('a per-slide writing-mode override wins over the inherited container value', async ({
  page,
}) => {
  await page.goto(writingModeUrl());
  await expect(page.locator('section.slide').nth(1)).toHaveCSS(
    'writing-mode',
    'horizontal-tb',
  );
});

test('vertical-rl actually reorients text flow (heading is taller than wide)', async ({
  page,
}) => {
  await page.goto(writingModeUrl());
  const heading = page.locator('section.slide').first().locator('h1');
  const box = (await heading.boundingBox())!;
  // A short CJK heading set horizontal-tb would be wide and short; under
  // vertical-rl the same glyphs stack into a tall, narrow column instead.
  expect(box.height).toBeGreaterThan(box.width);
});

test('the horizontal-tb override slide reads as wide, not tall', async ({
  page,
}) => {
  await page.goto(writingModeUrl());
  const heading = page.locator('section.slide').nth(1).locator('h2');
  const box = (await heading.boundingBox())!;
  expect(box.width).toBeGreaterThan(box.height);
});

test('writing-mode survives print media styles', async ({ page }) => {
  await page.emulateMedia({ media: 'print' });
  await page.goto(writingModeUrl());
  await expect(page.locator('.emiljs')).toHaveCSS(
    'writing-mode',
    'vertical-rl',
  );
  await expect(page.locator('section.slide').nth(1)).toHaveCSS(
    'writing-mode',
    'horizontal-tb',
  );
});
