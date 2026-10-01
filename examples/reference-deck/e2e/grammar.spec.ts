import { expect, test } from '@playwright/test';
import { grammarUrl } from './support.js';

/**
 * Browser-rendered checks for the Grammar of Slides design (phases 1-2,
 * deck-grammar.md): a real browser DOM/layout check that the bundled
 * `data-role` emission and `[data-variant~="…"]` CSS actually reach a
 * CLI-built artifact, complementing the jsdom-level unit tests in
 * packages/core (render.ts) and packages/themes (schema/bridge).
 *
 * JS disabled, same reasoning as content-types.spec.ts: this checks static
 * content-role/variant rendering, not deck-mode navigation.
 */
test.use({ javaScriptEnabled: false });

test.beforeEach(async ({ page }) => {
  await page.goto(grammarUrl());
});

test('a title-variant slide tags its heading title and the next paragraph subtitle', async ({
  page,
}) => {
  const slide = page.locator('section.slide[data-variant="title"]').first();
  await expect(slide.locator('h1[data-role="title"]')).toHaveText('emil.js');
  await expect(slide.locator('p[data-role="subtitle"]')).toHaveText(
    'A grammar for slide styling and layout',
  );
});

test('a section-variant slide tags its heading title with no subtitle to promote', async ({
  page,
}) => {
  const slide = page.locator('section.slide[data-variant="section"]');
  await expect(slide.locator('h1[data-role="title"]')).toHaveText(
    'Section one',
  );
  await expect(slide.locator('[data-role="subtitle"]')).toHaveCount(0);
});

test('a content-variant slide carries no title role on its heading', async ({
  page,
}) => {
  const slide = page.locator('section.slide[data-variant="content"]');
  await expect(slide.locator('h2')).toHaveText('An ordinary content slide');
  await expect(slide.locator('[data-role]')).toHaveCount(0);
});

test('a statement-variant slide tags its (single-paragraph) quote and centers via CSS', async ({
  page,
}) => {
  const slide = page.locator('section.slide[data-variant="statement"]');
  const quote = slide.locator('blockquote[data-role="quote"]');
  await expect(quote).toBeVisible();
  // A single-paragraph blockquote has no attribution to promote (only a
  // blockquote's own *last* paragraph, when there's more than one, becomes
  // the attribution role) -- and a statement slide's hero-bumped quote text
  // is meant to be one short line, not a multi-paragraph quote (which would
  // overflow the fixed slide box at that size).
  await expect(quote.locator('p')).toHaveCount(1);
  await expect(quote.locator('[data-role="attribution"]')).toHaveCount(0);
  // The bundled statement-variant CSS (phase 2): the mechanism proving a
  // theme's own display isn't a runtime/core concern here (issue #75), just
  // that the shape actually applies in a real build. Targets the slide's
  // content surface (base.css `.emiljs-surface`), not `section.slide` itself
  // (which is sized to the scaled footprint, not a flex/grid container).
  await expect(slide.locator('.emiljs-surface')).toHaveCSS('display', 'grid');
  // Neither this slide nor the document sets quote-color at slide scope for
  // *this* quote's variant chrome, but the document-level style: { quote-color }
  // (frontmatter) still inherits down: rgb(15, 118, 110) = #0f766e.
  await expect(quote).toHaveCSS('color', 'rgb(15, 118, 110)');
});

test('a blockquote outside statement tags quote and attribution, without the hero-text bump', async ({
  page,
}) => {
  // `section.slide` (not its `.emiljs-surface` child) carries `data-variant`.
  const slide = page
    .getByText('A quote outside')
    .locator('xpath=ancestor::section[contains(@class, "slide")]');
  const paragraphs = slide.locator('blockquote p');
  await expect(paragraphs).toHaveCount(2);
  await expect(paragraphs.last()).toHaveAttribute('data-role', 'attribution');
  await expect(paragraphs.first()).not.toHaveAttribute('data-role');
  const quote = slide.locator('blockquote[data-role="quote"]');
  await expect(quote).toBeVisible();
  await expect(slide).not.toHaveAttribute('data-variant', /.+/);
  // Inherits the document-level style: { quote-color } (frontmatter), same
  // as the statement slide's quote above -- proving it's a genuine cascade
  // default, not a one-off coincidence of a single slide.
  await expect(quote).toHaveCSS('color', 'rgb(15, 118, 110)');
});

test('a media-variant slide pairs with the full-bleed/fit-cover classes', async ({
  page,
}) => {
  const slide = page.locator('section.slide[data-variant="media"]');
  const img = slide.locator('img.full-bleed.fit-cover');
  await expect(img).toHaveCount(1);
  // Padding lives on the content surface (base.css `.emiljs-surface`), not
  // `section.slide` itself.
  await expect(slide.locator('.emiljs-surface')).toHaveCSS('padding', '0px');
});

test('a two-col-variant slide pairs the variant attribute with a .columns split', async ({
  page,
}) => {
  const slide = page.locator('section.slide[data-variant="two-col"]');
  await expect(slide).toHaveCount(1);
  const columns = slide.locator('.columns');
  await expect(columns).toHaveCSS('display', 'flex');
  await expect(columns.locator('> .column')).toHaveCount(2);
});

test('a per-slide style: override of a role token wins over its fallback chain', async ({
  page,
}) => {
  // `section.slide` (not its `.emiljs-surface` child) carries the inline
  // `style` attribute with the per-slide token override.
  const slide = page
    .getByText('Overriding a role token')
    .locator('xpath=ancestor::section[contains(@class, "slide")]');
  await expect(slide).toHaveAttribute('style', /--emiljs-title-color/);
  const title = slide.locator('[data-role="title"]');
  const subtitle = slide.locator('[data-role="subtitle"]');
  await expect(title).toHaveCSS('color', 'rgb(180, 83, 9)'); // #b45309
  await expect(subtitle).toHaveCSS('color', 'rgb(146, 64, 14)'); // #92400e
});

test("a per-slide style: override of quote-color beats this deck's own document-level default", async ({
  page,
}) => {
  // The document frontmatter sets style: { quote-color: "#0f766e" } (teal),
  // which the statement and "quote outside statement" slides above inherit
  // with no override of their own. This slide's own style: { quote-color }
  // is an inline declaration on the slide itself, so it wins locally over
  // the value inherited from the container -- standard CSS cascade, not
  // special-cased precedence logic.
  const quotes = page.locator('blockquote[data-role="quote"]');
  const last = quotes.last();
  await expect(last).toHaveCSS('color', 'rgb(190, 18, 60)'); // #be123c
});
