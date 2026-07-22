/**
 * PNG export (Stage 3, M3.b): a per-slide snapshot of the fixed canvas box. The
 * viewport is set to the canvas pixel size so the on-screen `zoom` resolves to
 * 1 (one slide fills the viewport at native size); each requested slide is
 * clipped by its measured box. `--scale` raises the device pixel ratio for
 * hi-dpi output without changing layout (scale-not-reflow, DESIGN 5.2).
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
  const height = Math.round(CANVAS_BASIS / params.aspect);
  await page.setViewport({
    width: CANVAS_BASIS,
    height,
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
