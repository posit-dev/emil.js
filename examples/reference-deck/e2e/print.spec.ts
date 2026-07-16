import { expect, test } from '@playwright/test';
import { artifactUrl } from './support.js';

// Gate D3a: print output is one slide per page. The deck has four slides, so a
// print-to-PDF must produce exactly four page objects.
test('print output is one slide per page', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'page.pdf() is chromium-only');
  await page.goto(artifactUrl('print'));

  const slideCount = await page.locator('.slide').count();
  expect(slideCount).toBe(4);

  const pdf = await page.pdf({
    preferCSSPageSize: true,
    printBackground: true,
  });
  // Count page objects in the PDF: each is `/Type /Page` (not `/Pages`).
  const pages = [...pdf.toString('latin1').matchAll(/\/Type\s*\/Page(?![s])/g)]
    .length;
  expect(pages).toBe(slideCount);
});
