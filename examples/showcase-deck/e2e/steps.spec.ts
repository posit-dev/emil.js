import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

// A purpose-built deck for the step state hooks (SPEC A44) and constructs
// (A45), in a real browser: the cascade layer, `reveal=none`, an effect written
// as final look plus a delta, and the unenhanced output.
const DECK = `---
title: Steps fixture
---

# Steps

<style>
.author-visible { visibility: visible; }
.fade { transition: opacity 120ms; }
.fade[data-emiljs-step-state="before"] { opacity: 0; }
.mark[data-emiljs-step-state="current"] { background: rgb(255, 255, 0); }
</style>

- Plain {.step}
- Kept {.step reveal=none}
- Author wins {.step .author-visible}
- Fade {.step .fade}
- Mark {.step .mark}
- Count {.step count=2}
- Together A {.step at=9}
- Together B {.step at=9}

::: {.step for="#chart"}
:::

::: {#chart}
Chart
:::
`;

const dir = mkdtempSync(join(tmpdir(), 'emiljs-steps-'));
const deckPath = join(dir, 'deck.md');
writeFileSync(deckPath, DECK);

const bin = fileURLToPath(
  new URL('../../../packages/cli/dist/bin.js', import.meta.url),
);

test.beforeAll(() => {
  execFileSync('node', [bin, 'build', deckPath, '--out', dir]);
});

const url = () => `file://${join(dir, 'index.html')}`;

const item = (page: Page, text: string) =>
  page.locator('li', { hasText: text }).first();

const style = (page: Page, text: string, prop: string) =>
  item(page, text).evaluate(
    (el, p) => getComputedStyle(el).getPropertyValue(p),
    prop,
  );

async function open(page: Page) {
  await page.goto(url());
  await page.locator('.emiljs').focus();
}

test('the layered rule hides a step before its turn, and an unlayered author rule beats it', async ({
  page,
}) => {
  await open(page);
  expect(await style(page, 'Plain', 'visibility')).toBe('hidden');
  expect(await style(page, 'Author wins', 'visibility')).toBe('visible');
  await expect(item(page, 'Plain')).toHaveAttribute(
    'data-emiljs-step-state',
    'before',
  );
  await page.keyboard.press('ArrowRight');
  await expect(item(page, 'Plain')).toHaveAttribute(
    'data-emiljs-step-state',
    'current',
  );
  expect(await style(page, 'Plain', 'visibility')).toBe('visible');
});

test('reveal=none keeps the step visible while it still gets state', async ({
  page,
}) => {
  await open(page);
  expect(await style(page, 'Kept', 'visibility')).toBe('visible');
  await expect(item(page, 'Kept')).toHaveAttribute(
    'data-emiljs-step-state',
    'before',
  );
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(item(page, 'Kept')).toHaveAttribute(
    'data-emiljs-step-state',
    'current',
  );
});

test('a state-keyed effect needs no script: fade in, then retarget when stepping back', async ({
  page,
}) => {
  await open(page);
  await expect.poll(() => style(page, 'Fade', 'opacity')).toBe('0');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  await expect(item(page, 'Fade')).toHaveAttribute(
    'data-emiljs-step-state',
    'current',
  );
  await expect.poll(() => style(page, 'Fade', 'opacity')).toBe('1');
  await page.keyboard.press('ArrowLeft');
  await expect(item(page, 'Fade')).toHaveAttribute(
    'data-emiljs-step-state',
    'before',
  );
  await expect.poll(() => style(page, 'Fade', 'opacity')).toBe('0');
});

test('current styles exactly the step that was just revealed', async ({
  page,
}) => {
  await open(page);
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await expect(item(page, 'Mark')).toHaveAttribute(
    'data-emiljs-step-state',
    'current',
  );
  expect(await style(page, 'Mark', 'background-color')).toBe(
    'rgb(255, 255, 0)',
  );
  await page.keyboard.press('ArrowRight');
  await expect(item(page, 'Mark')).toHaveAttribute(
    'data-emiljs-step-state',
    'after',
  );
  expect(await style(page, 'Mark', 'background-color')).not.toBe(
    'rgb(255, 255, 0)',
  );
});

test('a count=2 element is current for two presses, and a shared number is one press', async ({
  page,
}) => {
  await open(page);
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
  await expect(item(page, 'Count')).toHaveAttribute(
    'data-emiljs-step-state',
    'current',
  );
  expect(
    await item(page, 'Count').evaluate((el) =>
      (el as HTMLElement).style.getPropertyValue('--emiljs-step-local'),
    ),
  ).toBe('1');
  await page.keyboard.press('ArrowRight');
  expect(
    await item(page, 'Count').evaluate((el) =>
      (el as HTMLElement).style.getPropertyValue('--emiljs-step-local'),
    ),
  ).toBe('2');
  await page.keyboard.press('ArrowRight');
  // A and B share one press.
  await expect(item(page, 'Together A')).toHaveAttribute(
    'data-emiljs-step-state',
    'current',
  );
  await expect(item(page, 'Together B')).toHaveAttribute(
    'data-emiljs-step-state',
    'current',
  );
});

test('a for gate mirrors its state onto the target, and the slide carries the step', async ({
  page,
}) => {
  await open(page);
  const chart = page.locator('#chart');
  await expect(chart).toHaveAttribute(
    'data-emiljs-step-target-state',
    'before',
  );
  const slide = page.locator('section.slide').first();
  await expect(slide).toHaveAttribute('data-emiljs-step', '0');
  for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowRight');
  await expect(chart).toHaveAttribute(
    'data-emiljs-step-target-state',
    'current',
  );
  await expect(slide).toHaveAttribute('data-emiljs-step', '9');
  expect(
    await slide.evaluate((el) =>
      (el as HTMLElement).style.getPropertyValue('--emiljs-steps'),
    ),
  ).toBe('9');
});

test('without script every step is visible and nothing is stamped', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(url());
  for (const text of ['Plain', 'Fade', 'Together B']) {
    expect(await style(page, text, 'visibility')).toBe('visible');
  }
  expect(await style(page, 'Fade', 'opacity')).toBe('1');
  await expect(page.locator('[data-emiljs-step-state]')).toHaveCount(0);
  await expect(page.locator('[data-emiljs-step]')).toHaveCount(0);
  await context.close();
});
