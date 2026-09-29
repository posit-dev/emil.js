import { expect, test } from '@playwright/test';
import { deckUrl } from './support.js';

/**
 * Closes the gap issue #74 left open: `packages/themes/e2e/vocabulary.spec.ts`
 * proves the bundled class vocabulary CSS has a real computed effect, but
 * against a hand-built harness, not a CLI-built artifact; `packages/cli/test/
 * theme.test.ts` proves the CLI injects the vocabulary, but only checks the
 * CSS *text*. This test runs both halves at once: `deck.md`'s `class: center`
 * slide (frontmatter, per SPEC A5) goes through the real `emiljs build`
 * pipeline (scripts/build.mjs), and the assertion here reads the *computed*
 * style off the rendered artifact, not the injected CSS text.
 */
test('a `class: center` slide gets a real computed effect from the CLI-injected vocabulary', async ({
  page,
}) => {
  await page.goto(deckUrl());
  const centerSlide = page.locator('section.slide.center');
  await expect(centerSlide).toHaveCount(1);

  const surface = centerSlide.locator('.emiljs-surface');
  await expect(surface).toHaveCSS('align-content', 'center');
  await expect(surface).toHaveCSS('text-align', 'center');

  // A plain slide (no `class: center`) does not get this treatment: proves
  // the effect is the vocabulary rule reacting to the class, not an ambient
  // default every slide would get anyway.
  const plainSurface = page
    .locator('section.slide')
    .first()
    .locator('.emiljs-surface');
  await expect(plainSurface).not.toHaveCSS('align-content', 'center');
});
