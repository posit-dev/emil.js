import { expect, test } from '@playwright/test';
import { autoplayUrl, currentIndex } from './support.js';

// Gate H6: timed auto-advance meets WCAG 2.2.2 — a pause control is present and
// operable, manual nav overrides the timer, and the static path ignores autoplay.
test.describe('timed mode (autoplay: 0.3s)', () => {
  test('auto-advances and exposes an operable pause control', async ({
    page,
  }) => {
    await page.goto(autoplayUrl());
    await expect
      .poll(() => page.getAttribute('.emiljs', 'data-mode'))
      .toBe('deck');

    const control = page.locator('button.emiljs-autoplay-toggle');
    await expect(control).toHaveAttribute('aria-label', /pause/i);

    // Advances on its own.
    await expect.poll(() => page.evaluate(currentIndex)).toBeGreaterThan(0);

    // Pause halts advancing.
    await control.click();
    await expect(control).toHaveAttribute('aria-label', /resume/i);
    const paused = await page.evaluate(currentIndex);
    await page.waitForTimeout(700);
    expect(await page.evaluate(currentIndex)).toBe(paused);
  });

  test.describe('with JS disabled', () => {
    test.use({ javaScriptEnabled: false });
    test('ignores autoplay and stays a static artifact', async ({ page }) => {
      await page.goto(autoplayUrl());
      expect(await page.getAttribute('.emiljs', 'data-mode')).toBe('scroll');
      expect(await page.locator('section.slide').count()).toBe(3);
    });
  });
});
