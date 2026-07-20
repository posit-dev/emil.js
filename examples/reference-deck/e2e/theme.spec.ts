import { expect, test } from '@playwright/test';
import { deckUrl, themeDeckUrl } from './support.js';

/**
 * The runtime half of Phase 5's compile-time palette assertions: prove the full
 * YAML -> CLI -> injected-CSS path actually changes the rendered palette per
 * theme. The default deck (`theme: default`) is the light baseline; the dark and
 * editorial decks must resolve to a visibly different token set.
 */

const readToken = (prop: string) =>
  getComputedStyle(document.querySelector('.emiljs')!)
    .getPropertyValue(prop)
    .trim();

test('dark theme changes the rendered background token vs the light default', async ({
  page,
}) => {
  await page.goto(deckUrl());
  const lightBg = await page.evaluate(readToken, '--emiljs-bg');

  await page.goto(themeDeckUrl('dark'));
  const darkBg = await page.evaluate(readToken, '--emiljs-bg');

  expect(lightBg).not.toBe('');
  expect(darkBg).not.toBe('');
  expect(darkBg).not.toBe(lightBg);
});

test('editorial theme changes the rendered font-family vs the light default', async ({
  page,
}) => {
  await page.goto(deckUrl());
  const defaultFont = await page.evaluate(readToken, '--emiljs-font-family');

  await page.goto(themeDeckUrl('editorial'));
  const editorialFont = await page.evaluate(readToken, '--emiljs-font-family');

  expect(editorialFont).not.toBe(defaultFont);
  expect(editorialFont).toContain('serif');
});

test('a local .scss theme is compiled and injected (user-supplied file)', async ({
  page,
}) => {
  await page.goto(themeDeckUrl('custom'));
  // The SCSS `$brand-bg: #2d1b4e` compiles to a `--emiljs-bg` the CLI injects
  // after base.css, so the rendered token is the author's own value.
  const bg = await page.evaluate(readToken, '--emiljs-bg');
  expect(bg).toBe('#2d1b4e');
});

test('a layered theme list injects in order, last wins (additive)', async ({
  page,
}) => {
  await page.goto(themeDeckUrl('layered'));
  // `theme: [dark, ./themes/brand.scss]`: brand overrides the tokens it sets,
  // while the dark base shows through for the ones it does not.
  const bg = await page.evaluate(readToken, '--emiljs-bg');
  const font = await page.evaluate(readToken, '--emiljs-font-family');
  expect(bg).toBe('#2d1b4e'); // brand (last) wins over dark's #14161a
  expect(font).toContain('system-ui'); // unset by brand -> dark base shows through
});
