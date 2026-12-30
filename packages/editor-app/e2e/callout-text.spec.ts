import { expect, test, type Locator, type Page } from '@playwright/test';
import { waitForDeckReady } from './ready.js';

// Issue #609: editing the text of a callout opened the raw source of the whole
// callout, and committing the edit wrote its opening fence twice. Needs a real
// browser: which block is edited depends on where the pointer lands.

/** The first callout on the first slide that has a `.callout-note`. */
async function openCalloutSlide(
  page: Page,
): Promise<{ slide: Locator; callout: Locator }> {
  await page.goto('/');
  await waitForDeckReady(page);
  await page
    .locator('.filmstrip-thumb', { has: page.locator('.callout-note') })
    .first()
    .click();
  // The thumbnails are decks too, each with a current slide of its own.
  const slide = page.locator(
    'section[data-emiljs-current]:not(.filmstrip-thumb *)',
  );
  const callout = slide.locator('.callout-note[data-emiljs-anchor]').first();
  await expect(callout).toBeVisible();
  return { slide, callout };
}

/** Double-clicks near the start of `el`, through the drag overlay above it. */
async function doubleClickText(page: Page, el: Locator): Promise<void> {
  const box = (await el.boundingBox())!;
  await page.mouse.dblclick(box.x + 20, box.y + box.height / 2);
}

test('double-clicking the text of a callout edits only that paragraph', async ({
  page,
}) => {
  const { slide } = await openCalloutSlide(page);
  // Its text is one short line, so End reaches the end of it whatever the
  // platform's fonts wrap at.
  const callout = slide.locator('.callout-tip[data-emiljs-anchor]');
  const body = callout.locator(':scope > p');
  const before = await body.innerText();
  const count = await slide.locator('.callout-title').count();

  await doubleClickText(page, body);
  await expect(body).toHaveAttribute('contenteditable', 'true');
  await expect(callout).not.toContainText(':::');
  await page.keyboard.press('End');
  await page.keyboard.type(' Really.');
  await page.keyboard.press('Escape');

  await expect(body).not.toHaveAttribute('contenteditable', 'true');
  await expect(body).toHaveText(`${before} Really.`);
  await expect(slide.locator('.callout-title')).toHaveCount(count);
});

test('double-clicking the title of a callout edits its source, without doubling the fence', async ({
  page,
}) => {
  const { slide, callout } = await openCalloutSlide(page);
  const before = await callout.locator(':scope > p').innerText();
  const count = await slide.locator('.callout-title').count();

  await doubleClickText(page, callout.locator('.callout-title'));
  await expect(callout).toContainText('::: {.callout-note}');
  // Leaving without an edit puts the rendered callout back.
  await page.keyboard.press('Escape');
  await expect(callout).not.toContainText(':::');
  await expect(callout.locator('.callout-title')).toHaveText('Note');

  // The caret lands on the fence line, where the title was.
  await doubleClickText(page, callout.locator('.callout-title'));
  await expect(callout).toContainText('::: {.callout-note}');
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.type(' title="Rule"');
  await page.keyboard.press('Escape');

  await expect(callout.locator('.callout-title')).toHaveText('Rule');
  await expect(callout.locator(':scope > p')).toHaveText(before);
  await expect(slide.locator('.callout-title')).toHaveCount(count);
});
