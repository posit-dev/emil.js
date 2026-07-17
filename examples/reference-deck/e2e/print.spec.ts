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
  const bytes = pdf.toString('latin1');

  // Count page objects in the PDF: each is `/Type /Page` (not `/Pages`).
  const pages = [...bytes.matchAll(/\/Type\s*\/Page(?![s])/g)].length;
  expect(pages).toBe(slideCount);

  // The page box tracks the deck aspect ratio (16:9), not Letter.
  const box = bytes.match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/);
  expect(box).not.toBeNull();
  const [w, h] = [Number(box![1]), Number(box![2])];
  expect(w / h).toBeCloseTo(16 / 9, 2);
});
