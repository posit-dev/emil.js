import { expect, test } from '@playwright/test';
import { artifactUrl, slideCount } from './support.js';

// Gate D3a: print output is one slide per page, so a print-to-PDF must produce
// exactly as many page objects as the deck has slides.
test('print output is one slide per page', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'page.pdf() is chromium-only');
  await page.goto(artifactUrl('print'));

  const domSlideCount = await page.locator('.slide').count();
  expect(domSlideCount).toBe(slideCount);

  const pdf = await page.pdf({
    preferCSSPageSize: true,
    printBackground: true,
  });
  const bytes = pdf.toString('latin1');

  // Count page objects in the PDF: each is `/Type /Page` (not `/Pages`).
  const pages = [...bytes.matchAll(/\/Type\s*\/Page(?![s])/g)].length;
  expect(pages).toBe(domSlideCount);

  // The page box tracks the deck aspect ratio (16:9), not Letter.
  const box = bytes.match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/);
  expect(box).not.toBeNull();
  const [w, h] = [Number(box![1]), Number(box![2])];
  expect(w / h).toBeCloseTo(16 / 9, 2);
});

// Guards against the size-containment collapse: the slide must be a full 16:9
// box under print styles (not a thin strip), with body content laid out inside
// it rather than clipped at the top edge.
test('print slide fills the page and keeps its content', async ({ page }) => {
  await page.emulateMedia({ media: 'print' });
  await page.goto(artifactUrl('print'));

  const geo = await page.evaluate(() => {
    const slide = document.querySelector('.slide')!;
    const heading = slide.querySelector('h1, h2')!;
    const body = slide.querySelector('p, li, blockquote')!;
    const s = slide.getBoundingClientRect();
    const hd = heading.getBoundingClientRect();
    const bd = body.getBoundingClientRect();
    const inside = (r: DOMRect) =>
      r.height > 0 && r.top >= s.top - 1 && r.bottom <= s.bottom + 1;
    return {
      ratio: s.width / s.height,
      headingInside: inside(hd),
      bodyInside: inside(bd),
    };
  });

  expect(geo.ratio).toBeCloseTo(16 / 9, 1); // not collapsed to a strip
  expect(geo.headingInside).toBe(true); // not clipped at the top edge
  expect(geo.bodyInside).toBe(true); // body content is present, not dropped
});
