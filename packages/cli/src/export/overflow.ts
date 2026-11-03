/**
 * Overflow detection for `emiljs build --check` (issue #86). A slide is a hard
 * box with `overflow: clip`, so content past the edge silently disappears. This
 * measures, in the browser, which top-level blocks reach past each slide's box
 * so the build can say so instead of shipping a quietly cropped slide.
 *
 * The measuring itself is `findOverflow` from `@emiljs/runtime`, the same
 * function the editor's File > Check Overflow runs, so both tools agree on what
 * overflows. Like measure.ts, this pins `--emiljs-scale` to 1 by setting the
 * viewport width to the basis, so the page lays out in plain canvas pixels.
 */
import { findOverflow, OVERFLOW_TOLERANCE_PX } from '@emiljs/runtime/overflow';
import type { OverflowFinding } from '@emiljs/runtime/overflow';
import type { ExportPage } from './browser.js';
import { CANVAS_BASIS } from './png.js';

export type { OverflowFinding };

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

  // Passed as itself, not wrapped in a closure: the browser gets its source, and
  // `findOverflow` is self-contained, so it needs nothing from this module.
  return page.evaluate<OverflowFinding[], number>(
    findOverflow,
    OVERFLOW_TOLERANCE_PX,
  );
}
