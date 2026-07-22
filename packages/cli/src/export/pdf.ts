/**
 * PDF export (Stage 3, M3.b): the print path, not a separate engine.
 *
 * The artifact is built in print mode, so core's `@media print` CSS already
 * lays out one slide per page at the deck aspect (`@page size`, one `.slide`
 * per page via `break-after: page`). We simply load it and print to PDF with
 * `preferCSSPageSize: true` + backgrounds on, so the PDF is exactly what print
 * CSS produced (pixel-stable vs. on-screen, DESIGN 5.2). No layout is rebuilt.
 *
 * `--range` is honored by removing the unselected `.slide`s from the print DOM
 * before printing, so only the requested pages emit — the surviving slides keep
 * their per-page layout untouched.
 */
import { writeFileSync } from 'node:fs';
import type { ExportPage } from './browser.js';

export interface PdfExportParams {
  /** 1-based slide numbers to include, in order (from `parseRange`). */
  slides: number[];
  /** Absolute path of the `.pdf` file to write. */
  outFile: string;
}

/** Render the built (print-mode) artifact to a single PDF, one slide per page. */
export async function exportPdf(
  page: ExportPage,
  params: PdfExportParams,
): Promise<string[]> {
  // If a strict subset was requested, drop the other slides so they emit no
  // page. `parseRange` already returned all slides when no range was given, so
  // only prune when the selection is smaller than what's on the page.
  await page.evaluate((keep: number[]) => {
    const slides = Array.from(document.querySelectorAll('.emiljs .slide'));
    if (keep.length >= slides.length) return;
    const wanted = new Set(keep);
    slides.forEach((el, i) => {
      if (!wanted.has(i + 1)) el.remove();
    });
  }, params.slides);

  const buf = await page.pdf({
    printBackground: true,
    preferCSSPageSize: true,
  });
  writeFileSync(params.outFile, buf);
  return [params.outFile];
}
