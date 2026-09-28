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

/** Read a computed property off the nth element matching a selector. */
const readOn = ([selector, prop, index]: [string, string, number]) => {
  const el = document.querySelectorAll(selector)[index];
  return el ? getComputedStyle(el).getPropertyValue(prop).trim() : null;
};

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

test('a local plain-CSS theme is read and injected (user-supplied file)', async ({
  page,
}) => {
  await page.goto(themeDeckUrl('custom'));
  // brand.css declares `--emiljs-bg: #2d1b4e` directly (no compile step); the
  // CLI reads it and injects it after base.css, so the rendered token is the
  // author's own value.
  const bg = await page.evaluate(readToken, '--emiljs-bg');
  expect(bg).toBe('#2d1b4e');
});

test('a layered theme list injects in order, last wins (additive)', async ({
  page,
}) => {
  await page.goto(themeDeckUrl('layered'));
  // `theme: [dark, ./themes/brand.css]`: brand overrides the tokens it sets,
  // while the dark base shows through for the ones it does not.
  const bg = await page.evaluate(readToken, '--emiljs-bg');
  const font = await page.evaluate(readToken, '--emiljs-font-family');
  expect(bg).toBe('#2d1b4e'); // brand (last) wins over dark's #14161a
  expect(font).toContain('system-ui'); // unset by brand -> dark base shows through
});

/**
 * `variant` is a mechanism, not a bundled vocabulary: core emits `data-variant`,
 * and an author theme (`brand.css`) defines what a name means. The custom deck's
 * `focus` variant recolors the slide and centers/enlarges its text; the default
 * deck styles no `focus`, so the same attribute is a visual no-op there.
 */

test('a variant is styled by the author theme (recolor + center + enlarge)', async ({
  page,
}) => {
  await page.goto(themeDeckUrl('custom'));
  // Slide 1 has no variant (the author's brand bg); the first focus slide does.
  const plainBg = await page.evaluate(readOn, [
    'section.slide',
    '--emiljs-bg',
    0,
  ]);
  const focusBg = await page.evaluate(readOn, [
    'section[data-variant~="focus"]',
    '--emiljs-bg',
    0,
  ]);
  const focusAlign = await page.evaluate(readOn, [
    'section[data-variant~="focus"]',
    'text-align',
    0,
  ]);
  const plainSize = parseFloat(
    (await page.evaluate(readOn, ['section.slide', 'font-size', 0])) ?? '0',
  );
  const focusSize = parseFloat(
    (await page.evaluate(readOn, [
      'section[data-variant~="focus"]',
      'font-size',
      0,
    ])) ?? '0',
  );

  expect(focusBg).toBe('#0b3d2e'); // the theme's focus background
  expect(focusBg).not.toBe(plainBg); // recolored vs a plain slide
  expect(focusAlign).toBe('center'); // centered text
  expect(focusSize).toBeGreaterThan(plainSize); // a little bigger
});

test('a per-slide style override beats the variant (precedence)', async ({
  page,
}) => {
  await page.goto(themeDeckUrl('custom'));
  // The second focus slide adds `style: { bg: "#7c2d12" }`, emitted inline; an
  // inline --emiljs-bg beats the variant rule's, so the override wins.
  const overriddenBg = await page.evaluate(readOn, [
    'section[data-variant~="focus"]',
    '--emiljs-bg',
    1,
  ]);
  expect(overriddenBg).toBe('#7c2d12');
});

/**
 * "CSS as input" for a content-role token (Grammar of Slides phase 1): a
 * theme can set --emiljs-quote-color directly in its own stylesheet, with no
 * per-slide/document `style:` YAML involved at all -- the primary intended
 * path for these tokens, contrasted with the one-off `style:` override path
 * (packages/contract fixture 24, deck-grammar.md's own e2e coverage).
 */
test("a theme's own CSS sets a content-role token directly (no style: involved)", async ({
  page,
}) => {
  await page.goto(themeDeckUrl('custom'));
  const quoteColor = await page.evaluate(readOn, [
    '[data-role="quote"]',
    'color',
    0,
  ]);
  expect(quoteColor).toBe('rgb(251, 191, 36)'); // brand.css's --emiljs-quote-color: #fbbf24
});

test('a variant is a no-op under a theme that does not style it', async ({
  page,
}) => {
  await page.goto(deckUrl()); // deck.md, theme: default (no focus rule)
  const attr = await page.getAttribute(
    'section[data-variant~="focus"]',
    'data-variant',
  );
  expect(attr).toBe('focus'); // the hook is emitted
  const focusBg = await page.evaluate(readOn, [
    'section[data-variant~="focus"]',
    '--emiljs-bg',
    0,
  ]);
  const plainBg = await page.evaluate(readOn, [
    'section.slide',
    '--emiljs-bg',
    0,
  ]);
  expect(focusBg).toBe(plainBg); // but nothing styles it: identical to a plain slide
});
