import { expect, test } from '@playwright/test';
import { BRAND_FILES } from './brand-theme.js';
import { buildFixture } from './fixture.js';
import { deckUrl } from './support.js';

/**
 * The runtime half of Phase 5's compile-time palette assertions: prove the full
 * YAML -> CLI -> injected-CSS path actually changes the rendered palette per
 * theme. The default deck (`theme: default`) is the light baseline; each
 * scenario below declares its own minimal deck inline.
 */

const readToken = (prop: string) =>
  getComputedStyle(document.querySelector('.emiljs')!)
    .getPropertyValue(prop)
    .trim();

const themed = (theme: string, body = '# A slide') =>
  `---\ntitle: theme fixture\nlang: en\ntheme: ${theme}\n---\n\n${body}\n`;

test('dark theme changes the rendered background token vs the light default', async ({
  page,
}) => {
  await page.goto(deckUrl());
  const lightBg = await page.evaluate(readToken, '--emiljs-bg');

  await page.goto(buildFixture({ deck: themed('dark') }));
  const darkBg = await page.evaluate(readToken, '--emiljs-bg');

  expect(lightBg).not.toBe('');
  expect(darkBg).not.toBe('');
  expect(darkBg).not.toBe(lightBg);
});

test('a style: override wins over the theme token through the cascade', async ({
  page,
}) => {
  const body = `---\nstyle:\n  accent: "#f59e0b"\n---\n\n## An accent override\n\n<p class="accent">Amber, not the theme's blue.</p>`;
  await page.goto(buildFixture({ deck: themed('dark', body) }));
  const accent = await page.evaluate(() =>
    getComputedStyle(document.querySelector('section.slide')!).getPropertyValue(
      '--emiljs-accent',
    ),
  );
  expect(accent.trim()).toBe('#f59e0b');
});

test('editorial theme changes the rendered font-family vs the light default', async ({
  page,
}) => {
  await page.goto(deckUrl());
  const defaultFont = await page.evaluate(readToken, '--emiljs-font-family');

  await page.goto(buildFixture({ deck: themed('editorial') }));
  const editorialFont = await page.evaluate(readToken, '--emiljs-font-family');

  expect(editorialFont).not.toBe(defaultFont);
  expect(editorialFont).toContain('serif');
});

test('a local plain-CSS theme is read and injected (user-supplied file)', async ({
  page,
}) => {
  await page.goto(
    buildFixture({ deck: themed('./themes/brand.css'), files: BRAND_FILES }),
  );
  // brand.css declares `--emiljs-bg: #2d1b4e` directly (no compile step); the
  // CLI reads it and injects it after base.css, so the rendered token is the
  // author's own value.
  expect(await page.evaluate(readToken, '--emiljs-bg')).toBe('#2d1b4e');
});

test('a layered theme list injects in order, last wins (additive)', async ({
  page,
}) => {
  await page.goto(
    buildFixture({
      deck: themed('[dark, ./themes/brand.css]'),
      files: BRAND_FILES,
    }),
  );
  // brand overrides the tokens it sets, while the dark base shows through for
  // the ones it does not.
  const bg = await page.evaluate(readToken, '--emiljs-bg');
  const font = await page.evaluate(readToken, '--emiljs-font-family');
  expect(bg).toBe('#2d1b4e'); // brand (last) wins over dark's #14161a
  expect(font).toContain('system-ui'); // unset by brand -> dark base shows through
});

/**
 * "CSS as input" for a content-role token (Grammar of Slides phase 1): a theme
 * can set --emiljs-quote-color directly in its own stylesheet, with no
 * per-slide/document `style:` YAML involved at all.
 */
test("a theme's own CSS sets a content-role token directly (no style: involved)", async ({
  page,
}) => {
  await page.goto(
    buildFixture({
      deck: themed('./themes/brand.css', '> A quote'),
      files: BRAND_FILES,
    }),
  );
  const color = await page.evaluate(
    () =>
      getComputedStyle(document.querySelector('[data-role="quote"]')!).color,
  );
  expect(color).toBe('rgb(251, 191, 36)'); // brand.css's --emiljs-quote-color: #fbbf24
});
