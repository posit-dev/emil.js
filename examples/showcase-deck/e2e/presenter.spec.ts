import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

// A purpose-built deck so the presenter view is exercised on fragments, RTL,
// two notes blocks and a notes-free slide, in every browser project.
const DECK = `---
title: Presenter fixture
---

# One

::: notes
First notes for slide one.
:::

***

## Two

- Alpha {.fragment}
- Beta {.fragment}

::: notes
Notes for the fragment slide.
:::

::: notes
Second block, concatenated.
:::

***

## Three, no notes

***

---
dir: rtl
lang: ar
---

## Four, rtl

::: notes
Notes on an rtl slide.
:::
`;

const dir = mkdtempSync(join(tmpdir(), 'emiljs-presenter-'));
const deckPath = join(dir, 'deck.md');
writeFileSync(deckPath, DECK);
const shownDir = mkdtempSync(join(tmpdir(), 'emiljs-presenter-shown-'));
const shownPath = join(shownDir, 'deck.md');
writeFileSync(
  shownPath,
  DECK.replace('---\ntitle', '---\nshow-notes: true\ntitle'),
);

// Spawn the CLI rather than import it: loading @emiljs/cli in the Playwright
// worker pulls in jszip, which Node's loader rejects there.
const bin = fileURLToPath(
  new URL('../../../packages/cli/dist/bin.js', import.meta.url),
);

test.beforeAll(() => {
  execFileSync('node', [bin, 'build', deckPath, '--out', dir]);
  execFileSync('node', [bin, 'build', shownPath, '--out', shownDir]);
});

const url = () => `file://${join(dir, 'index.html')}`;

async function openPresenter(page: import('@playwright/test').Page) {
  await page.goto(url());
  await page.locator('.emiljs').focus();
  const popupPromise = page.waitForEvent('popup');
  await page.keyboard.press('s');
  return popupPromise;
}

test('shows notes, concatenates blocks, and says so when a slide has none', async ({
  page,
}) => {
  const popup = await openPresenter(page);
  await expect(popup.locator('.pv-notes')).toContainText('First notes');
  await page.keyboard.press('ArrowDown');
  await expect(popup.locator('.pv-notes')).toContainText(
    'Notes for the fragment',
  );
  await expect(popup.locator('.pv-notes')).toContainText('Second block');
  await page.keyboard.press('ArrowDown');
  await expect(popup.locator('.pv-notes')).toContainText('No notes');
  await page.keyboard.press('ArrowDown');
  await expect(popup.locator('.pv-notes')).toContainText('Notes on an rtl');
});

test('the next preview is fragment-aware', async ({ page }) => {
  const popup = await openPresenter(page);
  await page.keyboard.press('ArrowDown');
  await expect(popup.locator('.pv-count')).toHaveText(/^Slide 2 of 4$/);
  // At the start of slide 2 the next click reveals the first fragment on the
  // same slide, so the next frame is slide 2 (not slide 3).
  const nextShows = async () =>
    popup.locator('.pv-next .slide h2').first().textContent();
  await expect.poll(nextShows).toMatch(/Two/);
  // Step the deck through both fragments, then the next frame becomes slide 3.
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect.poll(nextShows).toMatch(/Three/);
});

test('the timer runs and reset zeroes it', async ({ page }) => {
  const popup = await openPresenter(page);
  await expect(popup.locator('.pv-timer')).toHaveText('00:00');
  await expect(popup.locator('.pv-timer')).not.toHaveText('00:00', {
    timeout: 3000,
  });
  await popup.getByRole('button', { name: /reset/i }).click();
  await expect(popup.locator('.pv-timer')).toHaveText('00:00');
});

test('buttons in the popup drive the deck', async ({ page }) => {
  const popup = await openPresenter(page);
  await popup.getByRole('button', { name: 'Next' }).click();
  await expect(
    page.locator('section.slide[data-emiljs-current]'),
  ).toHaveAttribute('id', 's2');
  await popup.getByRole('button', { name: 'Previous' }).click();
  await expect(
    page.locator('section.slide[data-emiljs-current]'),
  ).toHaveAttribute('id', 's1');
});

test('S toggles: a second press focuses the same window, not a second popup', async ({
  page,
}) => {
  const popup = await openPresenter(page);
  let extra = 0;
  page.context().on('page', () => extra++);
  await page.locator('.emiljs').focus();
  await page.keyboard.press('s');
  await page.waitForTimeout(300);
  expect(extra).toBe(0);
  expect(popup.isClosed()).toBe(false);
});

test('closing the opener closes the presenter, and closing the presenter leaves the deck working', async ({
  page,
}) => {
  const popup = await openPresenter(page);
  await popup.close();
  await page.locator('.emiljs').focus();
  await page.keyboard.press('ArrowDown');
  await expect(
    page.locator('section.slide[data-emiljs-current]'),
  ).toHaveAttribute('id', 's2');
  // Reopens cleanly after being closed.
  const again = page.waitForEvent('popup');
  await page.keyboard.press('s');
  const popup2 = await again;
  await expect(popup2.locator('.pv-count')).toHaveText(/^Slide 2 of 4$/);
  await page.close();
  await expect.poll(() => popup2.isClosed()).toBe(true);
});

test('notes stay hidden on screen and in print, and show-notes shows them in both', async ({
  page,
}) => {
  await page.goto(url());
  await page.emulateMedia({ media: 'print' });
  const hidden = await page
    .locator('aside.emiljs-notes')
    .evaluateAll((els) => els.map((e) => getComputedStyle(e).display));
  expect(hidden.length).toBe(4);
  expect(hidden.every((d) => d === 'none')).toBe(true);

  await page.goto(`file://${join(shownDir, 'index.html')}`);
  for (const media of ['screen', 'print'] as const) {
    await page.emulateMedia({ media });
    const shown = await page
      .locator('aside.emiljs-notes')
      .evaluateAll((els) => els.map((e) => getComputedStyle(e).display));
    expect(shown.length).toBe(4);
    expect(shown.every((d) => d !== 'none')).toBe(true);
  }
});
