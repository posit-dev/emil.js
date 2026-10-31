import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

// The shipped step effects (`.fade`, `.highlight-current`) and the video clip
// behavior, with no custom CSS or script in the deck: everything here comes
// from the bundled vocabulary and the runtime.
const DECK = `---
title: Effects fixture
---

# Effects

- Plain
- Fades in {.step .fade}
- Highlighted while current {.step .highlight-current}
- Last {.step}

***

# Video

<video id="clip" src="clip.webm" muted playsinline width="320"></video>

::: {.step for="#clip" data-step-start=0.5 data-step-end=1.2}
:::
`;

const dir = mkdtempSync(join(tmpdir(), 'emiljs-effects-'));
const deckPath = join(dir, 'deck.md');
writeFileSync(deckPath, DECK);
copyFileSync(
  fileURLToPath(new URL('./fixtures/clip.webm', import.meta.url)),
  join(dir, 'clip.webm'),
);

const bin = fileURLToPath(
  new URL('../../../packages/cli/dist/bin.js', import.meta.url),
);

test.beforeAll(() => {
  execFileSync('node', [bin, 'build', deckPath, '--out', dir]);
});

const url = (hash = '') => `file://${join(dir, 'index.html')}${hash}`;

const li = (page: Page, text: string) =>
  page.locator('li', { hasText: text }).first();

const css = (page: Page, text: string, prop: string) =>
  li(page, text).evaluate(
    (el, p) => getComputedStyle(el).getPropertyValue(p),
    prop,
  );

async function open(page: Page, hash = '') {
  await page.goto(url(hash));
  await page.locator('.emiljs').focus();
}

test('.fade hides its step until its turn and fades in, and back out when stepping back', async ({
  page,
}) => {
  await open(page);
  expect(await css(page, 'Fades in', 'visibility')).toBe('hidden');
  await expect.poll(() => css(page, 'Fades in', 'opacity')).toBe('0');
  await page.keyboard.press('ArrowRight');
  await expect(li(page, 'Fades in')).toHaveAttribute(
    'data-emiljs-step-state',
    'current',
  );
  await expect.poll(() => css(page, 'Fades in', 'opacity')).toBe('1');
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => css(page, 'Fades in', 'opacity')).toBe('0');
});

test('.highlight-current is highlighted only on its own step', async ({
  page,
}) => {
  await open(page);
  const clear = 'rgba(0, 0, 0, 0)';
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(li(page, 'Highlighted')).toHaveAttribute(
    'data-emiljs-step-state',
    'current',
  );
  await expect
    .poll(() => css(page, 'Highlighted', 'background-color'))
    .not.toBe(clear);
  await page.keyboard.press('ArrowRight');
  await expect(li(page, 'Highlighted')).toHaveAttribute(
    'data-emiljs-step-state',
    'after',
  );
  await expect
    .poll(() => css(page, 'Highlighted', 'background-color'))
    .toBe(clear);
});

test('without script the finished slide shows: nothing hidden, nothing highlighted', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(url());
  for (const text of ['Fades in', 'Highlighted', 'Last']) {
    expect(await css(page, text, 'visibility')).toBe('visible');
  }
  expect(await css(page, 'Fades in', 'opacity')).toBe('1');
  expect(await css(page, 'Highlighted', 'background-color')).toBe(
    'rgba(0, 0, 0, 0)',
  );
  await context.close();
});

test('reduced motion flattens the effect transitions', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await open(page);
  // Core already flattens every transition under reduced motion (to 0.001 ms),
  // so the effects need no rule of their own for it.
  for (const text of ['Fades in', 'Highlighted']) {
    const seconds = parseFloat(await css(page, text, 'transition-duration'));
    expect(seconds).toBeLessThan(0.00001);
  }
  await context.close();
});

test('the video clip plays from its start to its end on a forward press', async ({
  page,
}) => {
  await open(page, '#s2');
  const video = page.locator('#clip');
  await video.evaluate(
    (v: HTMLVideoElement) =>
      v.readyState >= 1 ||
      new Promise<void>((resolve) =>
        v.addEventListener('loadedmetadata', () => resolve(), { once: true }),
      ),
  );
  const now = () =>
    video.evaluate((v: HTMLVideoElement) => ({
      time: v.currentTime,
      paused: v.paused,
    }));
  // Before its step the video sits at its first frame.
  expect(await now()).toMatchObject({ paused: true });
  expect((await now()).time).toBeLessThan(0.1);

  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await now()).paused).toBe(false);
  expect((await now()).time).toBeGreaterThanOrEqual(0.45);
  // It stops by itself at the clip's end.
  await expect
    .poll(async () => (await now()).paused, { timeout: 5000 })
    .toBe(true);
  const stopped = await now();
  expect(stopped.time).toBeGreaterThanOrEqual(1.1);
  expect(stopped.time).toBeLessThan(1.6);
});

test('stepping back mid-clip stops it and rewinds, and a link lands paused', async ({
  page,
}) => {
  await open(page, '#s2');
  const video = page.locator('#clip');
  await video.evaluate(
    (v: HTMLVideoElement) =>
      v.readyState >= 1 ||
      new Promise<void>((resolve) =>
        v.addEventListener('loadedmetadata', () => resolve(), { once: true }),
      ),
  );
  await page.keyboard.press('ArrowRight');
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.paused))
    .toBe(false);
  await page.keyboard.press('ArrowLeft');
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.paused))
    .toBe(true);
  expect(
    await video.evaluate((v: HTMLVideoElement) => v.currentTime),
  ).toBeLessThan(0.1);

  // A link to the clip's step lands on its start frame without playing.
  await page.goto(url('#s2/1'));
  await page.reload();
  const landed = page.locator('#clip');
  await landed.evaluate(
    (v: HTMLVideoElement) =>
      v.readyState >= 1 ||
      new Promise<void>((resolve) =>
        v.addEventListener('loadedmetadata', () => resolve(), { once: true }),
      ),
  );
  expect(await landed.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  expect(
    await landed.evaluate((v: HTMLVideoElement) => v.currentTime),
  ).toBeGreaterThanOrEqual(0.45);
});
