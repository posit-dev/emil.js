import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const dist = fileURLToPath(new URL('../dist', import.meta.url));

test('the showcase deck loads in deck mode with every slide and no console errors', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });

  await page.goto(`file://${join(dist, 'index.html')}`);

  const slides = page.locator('section.slide');
  await expect(slides).toHaveCount(await slides.count());
  expect(await slides.count()).toBeGreaterThan(30);
  await expect(page.locator('section.slide[data-emiljs-current]')).toHaveCount(
    1,
  );
  expect(errors).toEqual([]);
});

test('the rtl slide and the footer/date/slide-number chrome render', async ({
  page,
}) => {
  await page.goto(`file://${join(dist, 'index.html')}`);
  await expect(page.locator('section.slide[dir="rtl"]')).toHaveCount(1);
  await expect(page.locator('.emiljs-footer')).toHaveCount(
    (await page.locator('section.slide').count()) - 1,
  );
  await expect(page.locator('.emiljs-footer-date')).toHaveCount(1);
});

test('speaker notes are in the DOM but never displayed (SPEC A42)', async ({
  page,
}) => {
  await page.goto(`file://${join(dist, 'index.html')}`);
  const notes = page.locator('aside.emiljs-notes');
  await expect(notes).toHaveCount(1);
  await expect(notes).toHaveAttribute('hidden', 'hidden');
  await expect(notes).toBeHidden();
  expect(await notes.evaluate((el) => getComputedStyle(el).display)).toBe(
    'none',
  );
  // Still present as text, so the runtime and export can read it.
  expect(await notes.textContent()).toContain('speaker notes for this slide');
});

test('S opens a presenter view that follows the deck and drives it (SPEC A42)', async ({
  page,
}) => {
  await page.goto(`file://${join(dist, 'index.html')}`);
  const notesIndex = await page.evaluate(() =>
    [...document.querySelectorAll('section.slide')].findIndex((s) =>
      s.querySelector('aside.emiljs-notes'),
    ),
  );
  expect(notesIndex).toBeGreaterThan(0);

  await page.locator('.emiljs').focus();
  const popupPromise = page.waitForEvent('popup');
  await page.keyboard.press('s');
  const popup = await popupPromise;

  // The view follows the deck, with a real, scaled copy of the current slide.
  await expect(popup.locator('.pv-count')).toHaveText(/^Slide 1 of \d+$/);
  const slide = popup.locator('.pv-current .slide');
  await expect(slide).toBeVisible();
  expect((await slide.boundingBox())!.width).toBeGreaterThan(200);

  // Keys in the popup drive the deck.
  await popup.locator('body').press('ArrowDown');
  await expect(popup.locator('.pv-count')).toHaveText(/^Slide 2 of \d+$/);
  await expect(
    page.locator('section.slide[data-emiljs-current]'),
  ).toHaveAttribute('id', 's2');

  // The overview jumps to a slide, and its notes show in the popup only.
  await popup.getByRole('button', { name: 'Overview' }).click();
  await popup.locator(`.pv-thumb[data-index="${notesIndex}"]`).click();
  await expect(popup.locator('.pv-notes')).toContainText(
    'speaker notes for this slide',
  );
  await expect(
    page.locator('section.slide[data-emiljs-current]'),
  ).toHaveAttribute('id', `s${notesIndex + 1}`);
  await expect(page.locator('aside.emiljs-notes')).toBeHidden();

  // Moving the deck moves the view.
  await page.keyboard.press('ArrowDown');
  await expect(popup.locator('.pv-count')).toHaveText(
    new RegExp(`^Slide ${notesIndex + 2} of`),
  );
  await expect(popup.locator('.pv-notes')).toContainText('No notes');
});

test('the showcase video slide plays its two clips on forward presses and rewinds on stepping back', async ({
  page,
}) => {
  await page.goto(`file://${join(dist, 'index.html')}`);
  // Land on the slide that holds the demo video, by its own id.
  const id = await page
    .locator('section.slide:has(#demo-clip)')
    .getAttribute('id');
  expect(id).toBeTruthy();
  await page.goto(`file://${join(dist, 'index.html')}#${id}`);
  await page.locator('.emiljs').focus();

  const video = page.locator('#demo-clip');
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
  expect(await now()).toMatchObject({ paused: true });

  // First press: seconds 0 to 2, then it stops by itself.
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await now()).paused).toBe(false);
  await expect
    .poll(async () => (await now()).paused, { timeout: 5000 })
    .toBe(true);
  expect((await now()).time).toBeGreaterThanOrEqual(1.9);
  expect((await now()).time).toBeLessThan(2.6);

  // Second press: seconds 3 to 5.
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await now()).paused).toBe(false);
  expect((await now()).time).toBeGreaterThanOrEqual(2.9);
  await expect
    .poll(async () => (await now()).paused, { timeout: 5000 })
    .toBe(true);
  expect((await now()).time).toBeGreaterThanOrEqual(4.9);
  expect((await now()).time).toBeLessThan(5.6);

  // Stepping back goes to the first clip's start frame and does not play.
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await now()).time).toBeLessThan(0.2);
  expect((await now()).paused).toBe(true);
});
