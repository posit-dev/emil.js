import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

// Inline core's base.css + this package's vocabulary.css into a harness so the
// gate is self-contained (no build, no server). Geometry is measured as ratios
// of the slide box, which are invariant under the base.css screen `zoom`.
const here = dirname(fileURLToPath(import.meta.url));
const baseCss = readFileSync(
  join(here, '..', '..', 'core', 'src', 'base.css'),
  'utf8',
);
const vocabularyCss = readFileSync(
  join(here, '..', 'src', 'vocabulary.css'),
  'utf8',
);

// A 1x1 transparent PNG, so <img> tests never touch the network.
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M8AAAMBAQDJ/pLvAAAAAElFTkSuQmCC';

const harness = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0}</style>
<style>${baseCss}</style>
<style>${vocabularyCss}</style>
</head><body>
<div class="emiljs" data-mode="scroll" lang="en" dir="ltr" tabindex="0">
  <div class="emiljs-live" aria-live="polite" aria-atomic="true"></div>
  <section class="slide" id="s1">
    <div class="emiljs-surface">
      <div class="marker top-right" style="width:10cqw;height:10cqw"></div>
    </div>
  </section>
  <section class="slide" id="s2">
    <div class="emiljs-surface">
      <div class="marker bottom-right bleed-right" style="width:20cqw;height:20cqw"></div>
    </div>
  </section>
  <section class="slide center" id="s3">
    <div class="emiljs-surface">
      <h1>Centered</h1>
    </div>
  </section>
  <section class="slide" id="s4">
    <div class="emiljs-surface">
      <img class="fit-cover" src="${PIXEL}" alt="">
    </div>
  </section>
  <section class="slide" id="s5">
    <div class="emiljs-surface">
      <div data-emiljs-positioned="true" style="--emiljs-pos-x:10%; --emiljs-pos-y:10%; --emiljs-pos-w:60%; --emiljs-pos-h:40%">
        <img src="${PIXEL}" alt="">
      </div>
      <img data-emiljs-positioned="true" style="--emiljs-pos-x:10%; --emiljs-pos-y:60%; --emiljs-pos-w:60%; --emiljs-pos-h:30%" src="${PIXEL}" alt="">
    </div>
  </section>
  <section class="slide" id="s6">
    <div class="emiljs-surface">
      <!-- A real committed image block (setPositionAttrs' fenced div around
           the actual <p><img></p> @emiljs/core renders for a Markdown image,
           not the bare <img> s5 above stands in with). -->
      <div data-emiljs-positioned="true" style="--emiljs-pos-x:10%; --emiljs-pos-y:10%; --emiljs-pos-w:60%; --emiljs-pos-h:40%">
        <p><img src="${PIXEL}" alt=""></p>
      </div>
    </div>
  </section>
</div>
</body></html>`;

/** Element geometry as fractions of its slide box (size-independent). */
async function geom(page: import('@playwright/test').Page, sel: string) {
  return page.evaluate((s) => {
    const el = document.querySelector(s)!;
    const slide = el.closest('.slide')!;
    const S = slide.getBoundingClientRect();
    const E = el.getBoundingClientRect();
    return {
      left: (E.left - S.left) / S.width,
      top: (E.top - S.top) / S.height,
      right: (E.right - S.left) / S.width,
      bottom: (E.bottom - S.top) / S.height,
    };
  }, sel);
}

const SMALL = { width: 480, height: 270 };
const LARGE = { width: 3840, height: 2160 };

test('location + edge helpers are size-independent', async ({ page }) => {
  await page.setContent(harness);

  await page.setViewportSize(SMALL);
  const smTopRight = await geom(page, '#s1 .marker');
  const smBleed = await geom(page, '#s2 .marker');

  await page.setViewportSize(LARGE);
  const lgTopRight = await geom(page, '#s1 .marker');
  const lgBleed = await geom(page, '#s2 .marker');

  // Identical placement at 480px and 3840px wide (the Stable Canvas, DESIGN 5.2).
  expect(lgTopRight.top).toBeCloseTo(smTopRight.top, 2);
  expect(lgTopRight.right).toBeCloseTo(smTopRight.right, 2);
  expect(lgBleed.right).toBeCloseTo(smBleed.right, 2);

  // top-right sits at the content-region inset (right edge = 1 - 5cqw = 0.95).
  expect(smTopRight.right).toBeCloseTo(0.95, 2);
  // bleed-right runs flush to the slide's right edge (right = 1.0), where the
  // box clips it, at every viewport size.
  expect(smBleed.right).toBeCloseTo(1.0, 2);
});

test('slide-scope center aligns content to the middle', async ({ page }) => {
  await page.setContent(harness);

  async function verticalCenter() {
    return page.evaluate(() => {
      const slide = document.querySelector('#s3')!;
      const h = slide.querySelector('h1')!;
      const S = slide.getBoundingClientRect();
      const H = h.getBoundingClientRect();
      return (H.top + H.height / 2 - S.top) / S.height;
    });
  }

  await page.setViewportSize(SMALL);
  const small = await verticalCenter();
  await page.setViewportSize(LARGE);
  const large = await verticalCenter();

  expect(small).toBeCloseTo(0.5, 1);
  expect(large).toBeCloseTo(small, 2);
});

test('fit-cover fills the slide box exactly', async ({ page }) => {
  await page.setContent(harness);
  await page.setViewportSize(LARGE);

  const img = await geom(page, '#s4 img.fit-cover');
  expect(img.left).toBeCloseTo(0, 2);
  expect(img.top).toBeCloseTo(0, 2);
  expect(img.right).toBeCloseTo(1, 2);
  expect(img.bottom).toBeCloseTo(1, 2);
});

test('a positioned image grows past its natural size instead of being capped at it (#206)', async ({
  page,
}) => {
  await page.setContent(harness);
  await page.setViewportSize(LARGE);

  // Wrapped case (committed drag/resize, `setPositionAttrs`'s fenced div):
  // the box's own geometry (left/top/right/bottom) is already covered by the
  // table rule's sibling test elsewhere; what's new here is the *inner* img
  // actually filling that box rather than keeping the 1x1 pixel's natural size.
  const wrapped = await geom(page, '#s5 [data-emiljs-positioned="true"] > img');
  expect(wrapped.right - wrapped.left).toBeCloseTo(0.6, 2);
  expect(wrapped.bottom - wrapped.top).toBeCloseTo(0.4, 2);

  // Direct case (live-drag, `DragResizeOverlay.applyLiveStyle`, before a
  // commit ever wraps the element): the img itself carries
  // `data-emiljs-positioned` and the custom properties.
  const direct = await geom(page, '#s5 img[data-emiljs-positioned="true"]');
  expect(direct.right - direct.left).toBeCloseTo(0.6, 2);
  expect(direct.bottom - direct.top).toBeCloseTo(0.3, 2);
});

test('a real committed image block (<p><img></p>, not a bare <img>) also fills its box (#205)', async ({
  page,
}) => {
  // Regression: a Markdown image's own top-level element is a <p> wrapping a
  // single <img> (@emiljs/editor's isImageElement), not the <img> itself, so
  // a committed drag/resize's fenced div wraps *that* -- the image is the
  // wrapper's grandchild, not its direct child, which the #206 fix's `> img`
  // selector alone never matched. Both the <p> and the image inside it need
  // to fill the box, or the image stays at its natural size while the
  // editor's resize handles (which track the wrapper box) show a mismatched
  // box around it.
  await page.setContent(harness);
  await page.setViewportSize(LARGE);

  const box = await geom(page, '#s6 [data-emiljs-positioned="true"]');
  const img = await geom(page, '#s6 [data-emiljs-positioned="true"] img');
  expect(img.left).toBeCloseTo(box.left, 2);
  expect(img.top).toBeCloseTo(box.top, 2);
  expect(img.right).toBeCloseTo(box.right, 2);
  expect(img.bottom).toBeCloseTo(box.bottom, 2);
});
