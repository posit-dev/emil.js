import { expect, test } from '@playwright/test';
import { waitForDeckReady } from './ready.js';

// Issue #136: the Background field's color/gradient panels, driven against a
// real browser rather than jsdom (`@emiljs/editor`'s vitest suite already
// covers the component logic in isolation) so the theme-swatch computed-style
// read and the actual `--slide-bg` paint are exercised for real. The Tauri
// native file dialog itself can't be driven by Playwright and stays a manual
// verification (see the plan doc / STATUS.md).
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForDeckReady(page);
});

/**
 * The Background dropdown's summary. On a narrower window the top bar moves it
 * into the left section's "..." menu, so open that first when it is not in the
 * row (the dropdown then opens in place, inside the menu).
 */
function backgroundSummary(page: import('@playwright/test').Page) {
  const summary = page
    .locator('.ed-menubar-left summary', { hasText: 'Background' })
    .first();
  return {
    async click() {
      if (!(await summary.isVisible())) {
        await page.getByRole('button', { name: 'More style options' }).click();
      }
      await summary.click();
    },
  };
}

test('color panel offers real theme swatches and writes one back to the slide', async ({
  page,
}) => {
  await backgroundSummary(page).click();

  const kindSelect = page.getByLabel('Background kind');
  await expect(kindSelect).toHaveValue('color');

  await page.getByRole('button', { name: 'Background color' }).click();

  // Deduped (issue #223 follow-up): the default theme reuses `accent`'s
  // color for `link` and `fg`'s for `header-color`, so of the 6 stable
  // color tokens only 4 are visually distinct.
  const swatches = page.getByRole('button', { name: /^Swatch /i });
  await expect(swatches).toHaveCount(4);

  // Pick a swatch unlikely to already match the slide's own default paint
  // (the 'bg' token's swatch, first in the list, often does).
  const swatch = swatches.nth(3);
  const swatchColor = (await swatch.getAttribute('aria-label'))!.replace(
    'Swatch ',
    '',
  );

  await swatch.click();

  // Issue #76: a picked color writes the `bg` style token (`--emiljs-bg`),
  // not `background`/`--slide-bg` -- `background` is applied as
  // `background-image` (SPEC A3), which can't hold a plain color.
  const slide = page.locator('section.slide').first();
  await expect(slide).toHaveAttribute('style', new RegExp('--emiljs-bg'));
  await expect(slide).not.toHaveAttribute('style', new RegExp('--slide-bg'));

  const [actual, expected] = await page.evaluate((color) => {
    const probe = document.createElement('div');
    probe.style.backgroundColor = color;
    document.body.append(probe);
    const expected = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const el = document.querySelector('section.slide')!;
    return [getComputedStyle(el).backgroundColor, expected];
  }, swatchColor);
  expect(actual).toBe(expected);
});

test('gradient panel builds a linear-gradient() and writes it to --slide-bg', async ({
  page,
}) => {
  await backgroundSummary(page).click();
  await page.getByLabel('Background kind').selectOption('gradient');

  await page.getByRole('button', { name: 'Stop 1 color' }).click();
  await page.getByLabel('Stop 1 color hex').fill('#ff0000');
  await page.getByRole('button', { name: 'Stop 2 color' }).click();
  await page.getByLabel('Stop 2 color hex').fill('#0000ff');

  const slide = page.locator('section.slide').first();
  await expect(slide).toHaveAttribute(
    'style',
    /linear-gradient\(180deg, #ff0000 0%, #0000ff 100%\)/,
  );
});
