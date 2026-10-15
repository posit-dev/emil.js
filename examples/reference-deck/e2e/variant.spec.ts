import { expect, test } from '@playwright/test';
import { BRAND_FILES } from './brand-theme.js';
import { buildFixture } from './fixture.js';

/**
 * `variant` is a mechanism, not a bundled vocabulary: core emits `data-variant`,
 * and an author theme (`brand.css`) defines what a name means. The deck below
 * has a plain slide, a focus slide, and a focus slide with a per-slide `style:`
 * override; the named classes are the test's hooks into them.
 */
const DECK = `---
title: variant fixture
lang: en
theme: ./themes/brand.css
---

---
class: plain
---

# Plain

***

---
class: focused
variant: focus
---

# A focus slide

***

---
class: overridden
variant: focus
style:
  bg: "#7c2d12"
---

# Focus, but style wins
`;

const NO_THEME_DECK = `---
title: variant no-op fixture
lang: en
theme: default
---

---
class: plain
---

# Plain

***

---
class: focused
variant: focus
---

# Focus under a theme that does not style it
`;

const read = ([selector, prop]: [string, string]) => {
  const el = document.querySelector(selector);
  return el ? getComputedStyle(el).getPropertyValue(prop).trim() : null;
};

test('a variant is styled by the author theme (recolor + center + enlarge)', async ({
  page,
}) => {
  await page.goto(buildFixture({ deck: DECK, files: BRAND_FILES }));
  const plainBg = await page.evaluate(read, ['.plain', '--emiljs-bg']);
  const focusBg = await page.evaluate(read, ['.focused', '--emiljs-bg']);
  const focusAlign = await page.evaluate(read, ['.focused', 'text-align']);
  const plainSize = parseFloat(
    (await page.evaluate(read, ['.plain', 'font-size'])) ?? '0',
  );
  const focusSize = parseFloat(
    (await page.evaluate(read, ['.focused', 'font-size'])) ?? '0',
  );

  expect(focusBg).toBe('#0b3d2e'); // the theme's focus background
  expect(focusBg).not.toBe(plainBg); // recolored vs a plain slide
  expect(focusAlign).toBe('center'); // centered text
  expect(focusSize).toBeGreaterThan(plainSize); // a little bigger
});

test('a per-slide style override beats the variant (precedence)', async ({
  page,
}) => {
  await page.goto(buildFixture({ deck: DECK, files: BRAND_FILES }));
  // `style: { bg }` is emitted inline; an inline --emiljs-bg beats the variant
  // rule's, so the override wins.
  expect(await page.evaluate(read, ['.overridden', '--emiljs-bg'])).toBe(
    '#7c2d12',
  );
});

test('a variant is a no-op under a theme that does not style it', async ({
  page,
}) => {
  await page.goto(buildFixture({ deck: NO_THEME_DECK }));
  expect(await page.getAttribute('.focused', 'data-variant')).toBe('focus'); // the hook is emitted
  const focusBg = await page.evaluate(read, ['.focused', '--emiljs-bg']);
  const plainBg = await page.evaluate(read, ['.plain', '--emiljs-bg']);
  expect(focusBg).toBe(plainBg); // but nothing styles it: identical to a plain slide
});
