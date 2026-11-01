import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

// The step behavior API (`deck.steps`) in real browsers, in both engines: the
// parts a DOM stand-in cannot judge. A page script reaches the deck through an
// extension's runtime half, defines a behavior that fades an
// element with `ctx.animate`, and the specs check that stepping back
// mid-flight reverses from where the animation is (no snap), that jumps and
// links do not animate, and that reduced motion is honored.
const DECK = `---
title: Behavior fixture
extensions:
  - fx
---

# Behaviors

- One {.step .fx}
- Two {.step}
- Three {.step}
`;

const INDEX = `export default { name: 'fx', apiVersion: 1, runtime: { enhancement: true } };`;

// The runtime half. It also keeps the deck and a log on the window, for the specs.
const RUNTIME = `
export default (deck) => {
  window.__log = window.__log || [];
  (window.__decks = window.__decks || []).push(deck);
  deck.steps.define({
    match: '.fx',
    apply(m, state, ctx) {
      window.__log.push(
        [state, ctx.local, ctx.instant ? 'instant' : 'animated', ctx.cause].join(':'),
      );
      ctx.animate(m.el, [{ opacity: 0 }, { opacity: 1 }], {
        duration: 400,
        easing: 'linear',
      });
    },
  });
};
`;

const dir = mkdtempSync(join(tmpdir(), 'emiljs-behaviors-'));
const deckPath = join(dir, 'deck.md');
writeFileSync(deckPath, DECK);
mkdirSync(join(dir, 'emiljs-extensions', 'fx'), { recursive: true });
writeFileSync(join(dir, 'emiljs-extensions', 'fx', 'index.js'), INDEX);
writeFileSync(join(dir, 'emiljs-extensions', 'fx', 'runtime.js'), RUNTIME);

const bin = fileURLToPath(
  new URL('../../../packages/cli/dist/bin.js', import.meta.url),
);

test.beforeAll(() => {
  execFileSync('node', [bin, 'build', deckPath, '--out', dir]);
});

const url = (hash = '') => `file://${join(dir, 'index.html')}${hash}`;

const opacity = (page: Page) =>
  page
    .locator('li.fx, li:has-text("One")')
    .first()
    .evaluate((el) => Number(getComputedStyle(el).opacity));

const log = (page: Page) =>
  page.evaluate(() => (window as unknown as { __log: string[] }).__log);

const idle = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as {
        __decks: { steps: { idle(): Promise<void> } }[];
      }
    ).__decks[0]!.steps.idle(),
  );

test('a press animates, and a change of mind mid-flight reverses from where it is, with no snap', async ({
  page,
}) => {
  await page.goto(url());
  await page.locator('.emiljs').focus();
  await idle(page);
  expect(await opacity(page)).toBe(0);

  // One task: press forward, let it run a moment, press back, read straight
  // away. A snap (cancel and restart) would read 0 or 1; reverse() continues.
  const seen = await page.evaluate(async () => {
    const root = document.querySelector('.emiljs')!;
    const key = (k: string) =>
      root.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: k,
          bubbles: true,
          cancelable: true,
        }),
      );
    const li = document.querySelector('li.fx, li:has(+ li)') as HTMLElement;
    const read = () => Number(getComputedStyle(li).opacity);
    key('ArrowRight');
    await new Promise((r) => setTimeout(r, 160));
    const before = read();
    key('ArrowLeft');
    const after = read();
    return { before, after };
  });
  expect(seen.before).toBeGreaterThan(0.15);
  expect(seen.before).toBeLessThan(0.85);
  expect(Math.abs(seen.after - seen.before)).toBeLessThan(0.1);

  await idle(page);
  expect(await opacity(page)).toBe(0);
  await expect(page.locator('.emiljs')).not.toHaveAttribute(
    'data-emiljs-steps-busy',
    /.*/,
  );
});

test('the deck is busy while an animation runs, and idle resolves when it is done', async ({
  page,
}) => {
  await page.goto(url());
  await page.locator('.emiljs').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.emiljs')).toHaveAttribute(
    'data-emiljs-steps-busy',
    '',
  );
  await idle(page);
  await expect(page.locator('.emiljs')).not.toHaveAttribute(
    'data-emiljs-steps-busy',
    /.*/,
  );
  expect(await opacity(page)).toBe(1);
});

test('a link with a step lands on the shown look without animating', async ({
  page,
}) => {
  await page.goto(url('#s1/2'));
  await page.locator('.emiljs').focus();
  // Applied once, instantly, on entering: no frame of animation.
  expect(await opacity(page)).toBe(1);
  expect((await log(page)).every((l) => l.includes(':instant:'))).toBe(true);
});

test('stepping forward and back repeatedly ends exactly where a jump would', async ({
  page,
}) => {
  await page.goto(url());
  await page.locator('.emiljs').focus();
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowRight']) {
    await page.keyboard.press(key);
  }
  await idle(page);
  const stepped = await opacity(page);
  await page.goto(url('#s1/2'));
  await page.reload();
  expect(stepped).toBe(await opacity(page));
});

test('reduced motion makes a press instant', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(url());
  await page.locator('.emiljs').focus();
  await page.keyboard.press('ArrowRight');
  expect(await opacity(page)).toBe(1);
  expect((await log(page)).at(-1)).toContain(':instant:');
  await context.close();
});
