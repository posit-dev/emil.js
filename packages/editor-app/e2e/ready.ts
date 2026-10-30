import { expect, type Page } from '@playwright/test';

/**
 * Wait until the editor has settled after startup.
 *
 * The app remounts its `<Deck>` once, a moment after load, when the code
 * highlighter finishes loading (`useDeckHighlighter` bumps the deck epoch), and
 * everything inside it, including the top bar's controls, is rebuilt. A test
 * that opened a dropdown just before then would find it replaced and closed.
 * The first highlighted code block (`.shiki`) appearing is exactly that
 * moment, and the default deck has code, so wait for it.
 */
export async function waitForDeckReady(page: Page): Promise<void> {
  await page.waitForSelector('.filmstrip-thumb');
  await expect(page.locator('.shiki').first()).toBeAttached();
}
