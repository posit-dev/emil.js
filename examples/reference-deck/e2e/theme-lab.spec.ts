import { expect, test } from '@playwright/test';
import { themeLabUrl } from './support.js';

/**
 * Gates for the default theme's typography and chrome, run on the theme lab
 * fixture (deck-theme-lab.md), which exercises every element the theme styles.
 * JS disabled, same reasoning as grammar.spec.ts: this is static rendering.
 */
test.use({ javaScriptEnabled: false });

// 24px is 18pt, the common floor for projected text (WCAG has no px minimum,
// but Berkeley DAP, UCLA, Microsoft and Cambridge all land here).
const MIN_TEXT_PX = 24;

test.beforeEach(async ({ page }) => {
  await page.goto(themeLabUrl());
});

test('no visible text is set below 24px', async ({ page }) => {
  const small = await page.evaluate((min) => {
    const found: string[] = [];
    const walker = document.createTreeWalker(
      document.querySelector('.emiljs') ?? document.body,
      NodeFilter.SHOW_TEXT,
    );
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = n.textContent?.trim();
      const el = n.parentElement;
      if (!text || !el) continue;
      if (el.closest('script, style, .emiljs-live')) continue;
      const style = getComputedStyle(el);
      // Hidden text (notes, closed details) is not read off the slide.
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      if (el.getClientRects().length === 0) continue;
      const px = parseFloat(style.fontSize);
      if (px < min) found.push(`${px.toFixed(1)}px "${text.slice(0, 40)}"`);
    }
    return found;
  }, MIN_TEXT_PX);
  expect(small).toEqual([]);
});

test('the footer is set at the chrome size, inside the content padding', async ({
  page,
}) => {
  const footer = page.locator('section.slide .emiljs-footer').first();
  await expect(footer).toBeVisible();
  const { fontSize, paddingLeft } = await footer.evaluate((el) => {
    const s = getComputedStyle(el);
    return { fontSize: parseFloat(s.fontSize), paddingLeft: s.paddingLeft };
  });
  expect(fontSize).toBeGreaterThanOrEqual(MIN_TEXT_PX);
  // The footer text lines up with the slide's content edge.
  const surface = page.locator('section.slide .emiljs-surface').first();
  await expect(footer).toHaveCSS(
    'padding-left',
    await surface.evaluate((el) => getComputedStyle(el).paddingLeft),
  );
  expect(paddingLeft).not.toBe('0px');
});

test('cover and section slides are left-aligned with an accent bar; a statement stays centered', async ({
  page,
}) => {
  for (const variant of ['title', 'section']) {
    const slide = page.locator(`section.slide[data-variant="${variant}"]`);
    const title = slide.first().locator('[data-role="title"]');
    await expect(slide.first().locator('.emiljs-surface')).toHaveCSS(
      'text-align',
      'start',
    );
    // The title's text starts at the content edge, not in the middle.
    const left = await title.evaluate((el) => {
      const s = el.closest('.slide')!.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(el);
      return (range.getBoundingClientRect().left - s.left) / s.width;
    });
    expect(left).toBeLessThan(0.1);
    // The bar is a border, not a background, so forced-colors keeps it.
    const bar = await title.evaluate((el) => {
      const s = getComputedStyle(el, '::before');
      return {
        border: parseFloat(s.borderBlockStartWidth),
        height: parseFloat(s.height),
        background: s.backgroundColor,
      };
    });
    expect(bar.border).toBeGreaterThan(0);
    expect(bar.height).toBe(0);
    expect(bar.background).toBe('rgba(0, 0, 0, 0)');
  }
  const statement = page.locator('section.slide[data-variant="statement"]');
  await expect(statement.locator('.emiljs-surface')).toHaveCSS(
    'text-align',
    'center',
  );
  // A statement is already a hero quote, so it carries no blockquote rule.
  await expect(statement.locator('[data-role="quote"]')).toHaveCSS(
    'border-inline-start-width',
    '0px',
  );
});
