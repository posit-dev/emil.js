import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDevServer } from '@emiljs/cli';
import { expect, test, type Page } from '@playwright/test';
import type { ViteDevServer } from 'vite';

// Gate H7: `emiljs dev` reflects a single-slide edit without a full page reload.
const here = dirname(fileURLToPath(import.meta.url));
let server: ViteDevServer;
let url: string;
let deckPath: string;

test.beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'emiljs-hmr-'));
  deckPath = join(dir, 'deck.md');
  cpSync(join(here, '..', 'deck.md'), deckPath);
  cpSync(join(here, '..', 'assets'), join(dir, 'assets'), { recursive: true });
  server = await createDevServer(deckPath, { port: 5210 });
  await server.listen();
  url = server.resolvedUrls!.local[0]!;
});

test.afterAll(async () => {
  await server.close();
});

test('a single-slide edit updates the DOM without a full reload', async ({
  page,
}: {
  page: Page;
}) => {
  await page.goto(url);
  await expect
    .poll(() => page.getAttribute('.emiljs', 'data-mode'))
    .toBe('deck'); // runtime loaded

  // Plant a sentinel that a full reload would clear.
  await page.evaluate(() => ((window as { __kept?: boolean }).__kept = true));

  const src = readFileSync(deckPath, 'utf8').replace('# emil.js', '# CHANGED');
  writeFileSync(deckPath, src);

  await expect(page.locator('section.slide h1').first()).toHaveText('CHANGED');
  expect(
    await page.evaluate(() => (window as { __kept?: boolean }).__kept),
  ).toBe(true); // no full reload
});
