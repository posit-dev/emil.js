/**
 * Overflow detection for `emiljs build --check` (issue #86). A slide is a hard
 * box with `overflow: clip`, so content past the edge silently disappears. This
 * measures, in the browser, which top-level blocks reach past each slide's box
 * so the build can say so instead of shipping a quietly cropped slide.
 *
 * Like measure.ts, it pins `--emiljs-scale` to 1 by setting the viewport width
 * to the basis, so `getBoundingClientRect` reports plain canvas pixels.
 */
import type { ExportPage } from './browser.js';
import { CANVAS_BASIS } from './png.js';

/** Overlap smaller than this (canvas px) is sub-pixel layout noise, not overflow. */
const TOLERANCE_PX = 1;

/** One top-level block that reaches past its slide's box. */
export interface OverflowFinding {
  /** 1-based slide number. */
  slide: number;
  /** The block's `data-emiljs-anchor` (SPEC A12), or null if it carries none. */
  anchor: string | null;
  /** The block's tag name, e.g. `p`, `ul`, `pre`, `figure`. */
  tag: string;
  /** A short excerpt of the block's text (or its image's alt/src), to recognize it by. */
  excerpt: string;
  /** How far, in canvas px, content reaches past each edge (0 where it stays inside). */
  past: { top: number; right: number; bottom: number; left: number };
}

export interface OverflowParams {
  /** Canvas aspect ratio (width/height); default 16:9. */
  aspect: number;
}

/** Measure every slide of the built (scroll-mode) artifact for overflowing blocks. */
export async function measureOverflow(
  page: ExportPage,
  params: OverflowParams,
): Promise<OverflowFinding[]> {
  const slideHeight = Math.round(CANVAS_BASIS / params.aspect);

  // Neutralize the scroll container so every slide lays out in normal flow.
  const count = await page.evaluate<number>(() => {
    const container = document.querySelector('.emiljs');
    if (container instanceof HTMLElement) {
      container.style.height = 'auto';
      container.style.blockSize = 'auto';
      container.style.overflow = 'visible';
      container.style.scrollSnapType = 'none';
    }
    return document.querySelectorAll('.emiljs .slide').length;
  });
  await page.setViewport({
    width: CANVAS_BASIS,
    height: Math.max(slideHeight, count * slideHeight),
    deviceScaleFactor: 1,
  });

  return page.evaluate<OverflowFinding[], number>((tolerance) => {
    const findings: OverflowFinding[] = [];
    const slides = Array.from(document.querySelectorAll('.emiljs .slide'));
    slides.forEach((slide, i) => {
      const surface = slide.querySelector('.emiljs-surface');
      if (!surface) return;
      const sr = slide.getBoundingClientRect();

      for (const block of Array.from(surface.children)) {
        const past = { top: 0, right: 0, bottom: 0, left: 0 };
        // The block itself always counts; a descendant counts unless something
        // between it and the block clips it (e.g. a scrolling `pre`).
        const clippedWithin = (el: Element): boolean => {
          for (
            let p = el.parentElement;
            p && p !== block;
            p = p.parentElement
          ) {
            const st = getComputedStyle(p);
            if (st.overflowX !== 'visible' || st.overflowY !== 'visible') {
              return true;
            }
          }
          const own = getComputedStyle(block);
          return (
            el !== block &&
            (own.overflowX !== 'visible' || own.overflowY !== 'visible')
          );
        };
        for (const el of [block, ...Array.from(block.querySelectorAll('*'))]) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) continue;
          if (el !== block && clippedWithin(el)) continue;
          past.top = Math.max(past.top, sr.top - r.top);
          past.left = Math.max(past.left, sr.left - r.left);
          past.bottom = Math.max(past.bottom, r.bottom - sr.bottom);
          past.right = Math.max(past.right, r.right - sr.right);
        }
        if (
          Math.max(past.top, past.right, past.bottom, past.left) <= tolerance
        ) {
          continue;
        }

        const text = (block.textContent ?? '').replace(/\s+/g, ' ').trim();
        const img = block.querySelector('img');
        const label =
          text || img?.getAttribute('alt') || img?.getAttribute('src') || '';
        findings.push({
          slide: i + 1,
          anchor: block.getAttribute('data-emiljs-anchor'),
          tag: block.tagName.toLowerCase(),
          excerpt: label.length > 48 ? `${label.slice(0, 47)}…` : label,
          past: {
            top: Math.round(past.top),
            right: Math.round(past.right),
            bottom: Math.round(past.bottom),
            left: Math.round(past.left),
          },
        });
      }
    });
    return findings;
  }, TOLERANCE_PX);
}
