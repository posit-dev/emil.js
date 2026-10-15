import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { currentIndex, deckUrl, slideCount } from './support.js';

// Gate H2: with JS disabled, the deck-enabled artifact is unchanged from the
// Stage 0 static scroll baseline — the runtime is non-load-bearing.
test.describe('non-load-bearing (JS disabled)', () => {
  test.use({ javaScriptEnabled: false });

  test('falls back to the scroll baseline (data-mode stays scroll)', async ({
    page,
  }) => {
    await page.goto(deckUrl());
    expect(await page.getAttribute('.emiljs', 'data-mode')).toBe('scroll');
    // Every slide is present and visible in the static output (no windowing).
    expect(await page.locator('section.slide').count()).toBe(slideCount);
    await expect(page.locator('section.slide h1').first()).toBeVisible();
  });
});

test.describe('deck mode (JS enabled)', () => {
  test('upgrades to deck mode and shows one slide at a time', async ({
    page,
  }) => {
    await page.goto(deckUrl());
    await expect
      .poll(() => page.getAttribute('.emiljs', 'data-mode'))
      .toBe('deck');
    expect(await page.evaluate(currentIndex)).toBe(0);
  });

  test('the enhanced deck is axe-core clean', async ({ page }) => {
    await page.goto(deckUrl());
    await expect
      .poll(() => page.getAttribute('.emiljs', 'data-mode'))
      .toBe('deck');
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(results.violations).toEqual([]);
  });

  // Gate H3: keyboard nav on KeyboardEvent.key (layout-safe named keys).
  test('keyboard navigation advances and jumps', async ({ page }) => {
    await page.goto(deckUrl());
    await expect
      .poll(() => page.getAttribute('.emiljs', 'data-mode'))
      .toBe('deck');
    await page.locator('.emiljs').focus();

    await page.keyboard.press('ArrowDown');
    expect(await page.evaluate(currentIndex)).toBe(1);
    await page.keyboard.press('End');
    expect(await page.evaluate(currentIndex)).toBe(slideCount - 1);
    await page.keyboard.press('Home');
    expect(await page.evaluate(currentIndex)).toBe(0);
    await page.keyboard.press('PageDown');
    expect(await page.evaluate(currentIndex)).toBe(1);
  });
});

// Gate H4: reduced-motion disables transition animation; nav is instant.
test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('no transition animation runs under prefers-reduced-motion', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(deckUrl());
    await expect
      .poll(() => page.getAttribute('.emiljs', 'data-mode'))
      .toBe('deck');
    await page.locator('.emiljs').focus();
    await page.keyboard.press('ArrowDown');
    // The transition is gated behind prefers-reduced-motion: no-preference, so
    // under reduce the current slide has no running animation.
    await expect
      .poll(() =>
        page.evaluate(() => {
          const cur = document.querySelector(
            'section.slide[data-emiljs-current]',
          );
          return cur ? cur.getAnimations().length : -1;
        }),
      )
      .toBe(0);
  });
});
