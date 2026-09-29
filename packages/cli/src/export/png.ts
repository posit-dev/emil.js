/**
 * PNG export (Stage 3, M3.b): a per-slide snapshot of the fixed canvas box.
 *
 * In scroll mode `.emiljs` is itself the scroll container (`overflow-y: auto`
 * + scroll-snap), so slides past the first sit outside the scrollport and
 * scrolling to them races snap/smooth animation. Instead we neutralize the
 * container (overflow visible, snap off) so every slide lays out in normal
 * document flow, set the viewport tall enough to hold them all, and clip each
 * slide by its measured box — fully deterministic, no scrolling. The canvas's
 * `--emiljs-scale` stays 1 because it is driven by the viewport *width* (kept
 * at the basis), so height does not rescale the slides (scale-not-reflow,
 * DESIGN 5.2).
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ExportPage } from './browser.js';

/** The authoring canvas width, matching `--emiljs-basis` in core's base.css. */
export const CANVAS_BASIS = 1280;

export interface PngExportParams {
  /** 1-based slide numbers to render. */
  slides: number[];
  /** Canvas aspect ratio (width/height); default 16:9. */
  aspect: number;
  /** Device pixel ratio for the output (default 1). */
  scale: number;
  /** Directory to write `slide-N.png` into. */
  outDir: string;
}

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Render the requested slides to `slide-N.png`, returning the written paths. */
export async function exportPng(
  page: ExportPage,
  params: PngExportParams,
): Promise<string[]> {
  const slideHeight = Math.round(CANVAS_BASIS / params.aspect);

  // Neutralize the scroll container so slides stack in normal flow, then report
  // how many there are so the viewport can be sized to hold them all.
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
    deviceScaleFactor: params.scale,
  });

  const rects = await page.evaluate<Rect[]>(() =>
    Array.from(document.querySelectorAll('.emiljs .slide')).map((el) => {
      const r = el.getBoundingClientRect();
      return {
        x: r.x + window.scrollX,
        y: r.y + window.scrollY,
        width: r.width,
        height: r.height,
      };
    }),
  );

  const written: string[] = [];
  for (const n of params.slides) {
    const rect = rects[n - 1];
    if (!rect) continue;
    const buf = await page.screenshot({ clip: rect });
    const file = join(params.outDir, `slide-${n}.png`);
    writeFileSync(file, buf);
    written.push(file);
  }
  return written;
}
