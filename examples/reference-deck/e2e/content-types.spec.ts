import { expect, test } from '@playwright/test';
import { contentTypesUrl } from './support.js';

/**
 * Browser-rendered checks for the Quarto-parity content constructs landed in
 * implementation/CONTENT-TYPES.md (Step 4 of the content-type test-coverage
 * plan): a real browser DOM/layout check, not just the jsdom/schema
 * validation the contract fixtures (packages/contract/fixtures) already
 * cover. One test per construct, keyed to deck-content-types.md's slides.
 *
 * JS disabled throughout: this checks static content rendering, not deck-mode
 * navigation, and the deck artifact's runtime otherwise upgrades to
 * `data-mode="deck"` (only the current slide visible), which would hide every
 * slide but the first (deck.spec.ts's "non-load-bearing" tests use the same
 * pattern for the same reason).
 */
test.use({ javaScriptEnabled: false });

test.beforeEach(async ({ page }) => {
  await page.goto(contentTypesUrl());
});

test('table renders with per-column alignment', async ({ page }) => {
  const table = page.locator('table');
  await expect(table).toBeVisible();
  await expect(table.locator('th').first()).toHaveCSS('text-align', 'left');
  await expect(table.locator('th').nth(1)).toHaveCSS('text-align', 'center');
  await expect(table.locator('th').nth(2)).toHaveCSS('text-align', 'right');
});

test('strikethrough, sup, sub, and typographer replacements render', async ({
  page,
}) => {
  await expect(page.locator('del')).toHaveText('wrong');
  await expect(page.locator('sub')).toHaveText('2');
  await expect(page.locator('sup')).toHaveText('2');
  await expect(page.getByText('“Smart quotes”')).toBeVisible();
  await expect(
    page.getByText('em dash – like this – and an ellipsis…'),
  ).toBeVisible();
});

test('task list renders disabled checkboxes, checked only for done items', async ({
  page,
}) => {
  const checkboxes = page.locator('.task-list-item-checkbox');
  await expect(checkboxes).toHaveCount(3);
  await expect(checkboxes.nth(0)).toBeDisabled();
  await expect(checkboxes.nth(0)).toBeChecked();
  await expect(checkboxes.nth(2)).not.toBeChecked();
});

test('definition list renders one dt with two dd', async ({ page }) => {
  await expect(page.locator('dl dt')).toHaveCount(1);
  await expect(page.locator('dl dd')).toHaveCount(2);
});

test('aside and callout render as classed divs', async ({ page }) => {
  await expect(page.locator('div.aside')).toBeVisible();
  await expect(page.locator('div.callout-note')).toBeVisible();
});

test('content-overflow slide carries the smaller class', async ({ page }) => {
  await expect(page.locator('section.slide.smaller')).toHaveCount(1);
});

test('video and iframe embeds are present in the DOM', async ({ page }) => {
  await expect(page.locator('video')).toHaveCount(1);
  await expect(page.locator('video source')).toHaveCount(1);
  const iframe = page.locator('iframe');
  await expect(iframe).toHaveCount(1);
  // The trusted (unsanitized) build path: no forced sandbox here (SPEC A21
  // only forces one on the sanitizing path), but the embed itself must load.
  await expect(
    page.frameLocator('iframe').getByText('Embedded content'),
  ).toBeVisible();
});

test('.columns/.column lay out as a row flexbox, ratio via width', async ({
  page,
}) => {
  const columns = page.locator('div.columns').first();
  await expect(columns).toHaveCSS('display', 'flex');
  const cols = columns.locator('> .column');
  await expect(cols).toHaveCount(2);
  const [narrow, wide] = await Promise.all([
    cols.nth(0).boundingBox(),
    cols.nth(1).boundingBox(),
  ]);
  // The unstyled first column gets more than the width=30 second column.
  expect(narrow!.width).toBeGreaterThan(wide!.width);
});

test('.rows/.row lay out as a column flexbox and can nest .columns', async ({
  page,
}) => {
  const rows = page.locator('div.rows');
  await expect(rows).toHaveCSS('display', 'flex');
  await expect(rows).toHaveCSS('flex-direction', 'column');
  const rowChildren = rows.locator('> .row');
  await expect(rowChildren).toHaveCount(2);
  // The second .row nests a .columns, proving either direction of nesting.
  await expect(rowChildren.nth(1).locator('> .columns')).toHaveCount(1);
});
