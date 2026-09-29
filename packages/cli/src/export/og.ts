/**
 * Social card (`ogImage`) export (Stage 3, M3.c tail). A card is one PNG of a
 * chosen slide at social dimensions (1200×630 default), reusing the same
 * browser/snapshot machinery as png.ts. `build` links it via `<meta
 * property="og:image">`; the render itself is a single full-viewport
 * screenshot of the isolated slide, letterboxed to the card by the canvas's
 * own fit-to-viewport `--emiljs-scale` (scale-not-reflow, DESIGN 5.2).
 */
import { writeFileSync } from 'node:fs';
import type { ExportPage } from './browser.js';

/** Default social-card geometry and output filename. */
export const OG_DEFAULTS = { width: 1200, height: 630, file: 'og-image.png' };

/**
 * Resolve an `ogImage` spec to a 1-based slide number, or `null` when no card
 * is requested. Accepts `true`/`'auto'` (slide 1), `'slide-N'`, or a number.
 */
export function resolveOgSlide(
  spec: string | number | boolean | undefined,
): number | null {
  if (spec == null || spec === false) return null;
  if (spec === true || spec === 'auto') return 1;
  if (typeof spec === 'number') return spec >= 1 ? Math.floor(spec) : null;
  const m = String(spec).match(/^slide-?(\d+)$/i);
  if (m) return Number(m[1]);
  if (/^\d+$/.test(String(spec).trim())) return Number(String(spec).trim());
  return null;
}

/** The `<head>` markup linking a generated social card (og + twitter). */
export function ogMetaTags(file: string): string {
  return (
    `<meta property="og:image" content="${file}">\n` +
    `<meta name="twitter:image" content="${file}">\n` +
    `<meta name="twitter:card" content="summary_large_image">`
  );
}

export interface OgExportParams {
  /** 1-based slide number to render. */
  slide: number;
  /** Card dimensions in pixels. */
  width: number;
  height: number;
  /** Absolute path of the `.png` file to write. */
  outFile: string;
}

/** Render one slide, centered and fit to the card box, to a social PNG. */
export async function exportOg(
  page: ExportPage,
  params: OgExportParams,
): Promise<string[]> {
  // Isolate the chosen slide and center it (deck-mode layout); the canvas's
  // width-driven scale then fits it into the card viewport, letterboxed.
  await page.evaluate((idx: number) => {
    const container = document.querySelector('.emiljs');
    if (container instanceof HTMLElement) {
      container.style.display = 'grid';
      container.style.placeItems = 'center';
      container.style.height = '100dvh';
      container.style.blockSize = '100dvh';
      container.style.overflow = 'hidden';
      container.style.scrollSnapType = 'none';
    }
    document.querySelectorAll('.emiljs .slide').forEach((el, i) => {
      if (el instanceof HTMLElement) {
        el.style.display = i + 1 === idx ? 'block' : 'none';
      }
    });
  }, params.slide);

  await page.setViewport({
    width: params.width,
    height: params.height,
    deviceScaleFactor: 1,
  });

  const buf = await page.screenshot();
  writeFileSync(params.outFile, buf);
  return [params.outFile];
}
