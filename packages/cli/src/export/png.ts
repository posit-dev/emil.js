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

  // Neutralize the scroll container so slides stack in normal flow.
  await page.evaluate<void>(() => {
    const container = document.querySelector('.emiljs');
    if (container instanceof HTMLElement) {
      container.style.height = 'auto';
      container.style.blockSize = 'auto';
      container.style.overflow = 'visible';
      container.style.scrollSnapType = 'none';
      // Room below the last slide: the document would otherwise end at its
      // fractional bottom edge and a whole-pixel clip would be cut short.
      container.style.paddingBottom = '2px';
    }
  });

  // One slide tall, so the viewport never grows with the deck (a viewport of
  // `count × slideHeight` crashes the browser on very large decks). The extra
  // pixel absorbs the sub-pixel offset the last slide keeps when the document
  // cannot scroll it flush to the top (fractional slide heights).
  await page.setViewport({
    width: CANVAS_BASIS,
    height: slideHeight + 1,
    deviceScaleFactor: params.scale,
  });

  const written: string[] = [];
  for (const n of params.slides) {
    // Scroll the slide to the top of the viewport, then measure it
    // (viewport coordinates), so each capture is a plain on-screen clip.
    const rect = await page.evaluate<Rect | null, number>((index) => {
      const el = document.querySelectorAll('.emiljs .slide')[index];
      if (!el) return null;
      el.scrollIntoView({ block: 'start', inline: 'start' });
      const r = el.getBoundingClientRect();
      return {
        x: r.x,
        y: r.y,
        width: r.width,
        height: r.height,
      };
    }, n - 1);
    if (!rect) continue;
    // Size the clip from the canvas box, not the measured one: a fractional
    // box (719.99, or 1706.67 for a 3:4 deck) would otherwise truncate to a
    // 1px-short image instead of `1280 × round(1280/aspect)`.
    const buf = await page.screenshot({
      clip: {
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: CANVAS_BASIS,
        height: slideHeight,
      },
    });
    const file = join(params.outDir, `slide-${n}.png`);
    writeFileSync(file, buf);
    written.push(file);
  }
  return written;
}
