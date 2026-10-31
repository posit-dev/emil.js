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
 *
 * `--steps` then expands each surviving slide that has steps into one page per
 * state: the base state, then each step. The page has no runtime, so the step
 * helpers (`@emiljs/runtime`'s `steps.global.js`) are loaded into it and make
 * the copies; print CSS still gives each its own page. Range first, then
 * expand, so `--range 2` prints every state of slide 2.
 */
import { writeFileSync } from 'node:fs';
import type { ExportPage } from './browser.js';

export interface PdfExportParams {
  /** 1-based slide numbers to include, in order (from `parseRange`). */
  slides: number[];
  /** Absolute path of the `.pdf` file to write. */
  outFile: string;
  /**
   * One page per step: the source of the step helpers bundle, which is loaded
   * into the page to expand every slide that has steps. Omit for one page per
   * slide in its final state (the default).
   */
  stepsJs?: string;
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

  if (params.stepsJs) {
    // The page has no runtime: load the helpers, then let them expand it.
    await page.evaluate((source: string) => {
      (0, eval)(source);
    }, params.stepsJs);
    await page.evaluate(() => {
      const api = (
        window as unknown as {
          __emiljsSteps: { expandStepsForPrint(root?: ParentNode): number[] };
        }
      ).__emiljsSteps;
      api.expandStepsForPrint(document);
    });
  }

  const buf = await page.pdf({
    printBackground: true,
    preferCSSPageSize: true,
  });
  writeFileSync(params.outFile, buf);
  return [params.outFile];
}
