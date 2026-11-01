import { expect, test } from '@playwright/test';

// Issue #142 (SPEC A42): the speaker-notes pane, driven in a real browser
// (the vitest suite covers the component against a stand-in deck).
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.waitForSelector('.filmstrip-thumb');
  // The pane starts collapsed; open it (it stays open across slides).
  await expect(page.locator('.notes-pane')).not.toHaveAttribute('open', '');
  await page.locator('.notes-pane summary').click();
});

test('typing notes commits on blur, badges the filmstrip, survives navigation and undoes in one step', async ({
  page,
}) => {
  const notes = page.getByLabel('Speaker notes for slide 2');
  await page.locator('.filmstrip-thumb').nth(1).click();
  await expect(notes).toBeVisible();

  await notes.fill('Remember to pause here.');
  // Nothing is committed (or badged) until the textarea loses focus.
  await expect(
    page.locator('.filmstrip-thumb').nth(1).locator('.filmstrip-notes-badge'),
  ).toHaveCount(0);
  await page.locator('.filmstrip-thumb').nth(2).click();

  const badged = page
    .locator('.filmstrip-thumb')
    .nth(1)
    .locator('.filmstrip-notes-badge');
  await expect(badged).toHaveCount(1);
  await expect(page.getByLabel('Speaker notes for slide 3')).toHaveValue('');

  // Back on slide 2 the notes are still there.
  await page.locator('.filmstrip-thumb').nth(1).click();
  await expect(page.getByLabel('Speaker notes for slide 2')).toHaveValue(
    'Remember to pause here.',
  );

  // The notes never render on the canvas.
  await expect(page.locator('aside.emiljs-notes').first()).toBeHidden();

  // One edit is one undo step.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByLabel('Speaker notes for slide 2')).toHaveValue('');
  await expect(badged).toHaveCount(0);
});

test('Present, then S, opens the React presenter view with the typed notes', async ({
  page,
}) => {
  await page.locator('.filmstrip-thumb').nth(1).click();
  // Left focused and uncommitted on purpose: entering present mode must
  // commit the draft (the pane commits on unmount).
  await page.getByLabel('Speaker notes for slide 2').fill('Say hello first.');
  // On a narrow window the control sits behind the toolbar's overflow menu.
  const present = page.getByRole('button', { name: 'Present', exact: true });
  if (!(await present.isVisible())) {
    await page.getByRole('button', { name: 'More actions' }).click();
  }
  await present.click();

  const deck = page.locator('.emiljs');
  await deck.focus();
  const popupPromise = page.waitForEvent('popup');
  await page.keyboard.press('s');
  const popup = await popupPromise;

  // Present starts on the slide being edited.
  await expect(popup.locator('.pv-count')).toHaveText(/^Slide 2 of \d+$/);
  await expect(popup.locator('.pv-notes')).toContainText('Say hello first.');
  // Keys in the popup drive the React deck too.
  await popup.locator('body').press('ArrowDown');
  await expect(popup.locator('.pv-count')).toHaveText(/^Slide 3 of \d+$/);
  await expect(popup.locator('.pv-notes')).toContainText('No notes');
});

test('S while editing does nothing (the pane is for typing)', async ({
  page,
}) => {
  let opened = false;
  page.on('popup', () => (opened = true));
  await page.locator('.filmstrip-thumb').nth(1).click();
  await page.getByLabel('Speaker notes for slide 2').fill('sss');
  await page.waitForTimeout(300);
  expect(opened).toBe(false);
});

test('clearing the notes removes the block and the badge', async ({ page }) => {
  await page.locator('.filmstrip-thumb').nth(1).click();
  const notes = page.getByLabel('Speaker notes for slide 2');
  await notes.fill('Temporary.');
  await page.locator('.filmstrip-thumb').nth(2).click();
  const badge = page
    .locator('.filmstrip-thumb')
    .nth(1)
    .locator('.filmstrip-notes-badge');
  await expect(badge).toHaveCount(1);
  await page.locator('.filmstrip-thumb').nth(1).click();
  await notes.fill('');
  await page.locator('.filmstrip-thumb').nth(2).click();
  await expect(badge).toHaveCount(0);
});
