/**
 * `emiljs export` — snapshot a built deck to PDF/PNG/PPTX via a user-provided
 * browser (Stage 3, M3.b/M3.c). The command builds a throwaway artifact in the
 * mode each format needs, resolves a `BrowserDriver`, and dispatches. Phase 2
 * landed the scaffold + PNG, Phase 3 PDF, Phase 4 PPTX.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import {
  basename,
  dirname,
  extname,
  isAbsolute,
  join,
  resolve,
} from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from '@emiljs/core';
import { build } from './build.js';
import { type BrowserDriver } from '../export/browser.js';
import { puppeteerDriver } from '../export/driver-puppeteer.js';
import { fetchProviderFonts } from '../export/fontFetch.js';
import { loadExtensions } from '../extensions.js';
import { loadHighlighter } from '../highlight.js';
import { exportPdf } from '../export/pdf.js';
import { exportPng } from '../export/png.js';
import { exportPptx } from '../export/pptx.js';
import {
  exportOg,
  OG_DEFAULTS,
  resolveOgSlide,
  type OgExportParams,
} from '../export/og.js';
import { parseRange } from '../export/range.js';
import { getAssets } from '../assets.js';
import {
  InvalidOgImageError,
  MissingFormatError,
  StepsFormatError,
} from '../errors.js';

export type ExportFormat = 'pdf' | 'png' | 'pptx';

export interface ExportOptions {
  /** Raster/vector format. Omitted when `ogImage` requests a social card. */
  format?: ExportFormat;
  out?: string;
  range?: string;
  scale?: number;
  /**
   * PDF only: one page per step instead of one per slide. A slide with S steps
   * becomes S + 1 pages (the base state, then each step); a slide with none
   * stays one page. Default: one page per slide in its final state.
   */
  steps?: boolean;
  /** Social card instead of a `--format` export: `auto`/`true`, `slide-N`, or a number. */
  ogImage?: string | number | boolean;
  /** Explicit browser executable path (else discovered / from env). */
  browser?: string;
  theme?: string;
  /** Download provider fonts at build time (issue #227) instead of loading them over the network when the browser captures. */
  fetchFonts?: boolean;
  /** Override the driver (tests inject a Playwright-backed one). */
  driver?: BrowserDriver;
  /** `false` (the `--no-extensions` flag) skips every third-party extension. */
  extensions?: boolean;
}

const DEFAULT_ASPECT = 16 / 9;

/**
 * Resolve a single-file output path for a `.<ext>` export. `--out` may name the
 * file directly (when it ends in `.<ext>`) or a directory to drop
 * `<deckname>.<ext>` into; unset defaults to `<deckname>.<ext>` in the cwd.
 */
function resolveFileOut(
  out: string | undefined,
  input: string,
  ext: string,
): string {
  const named = `${basename(input, extname(input))}.${ext}`;
  if (!out) return resolve(process.cwd(), named);
  const abs = isAbsolute(out) ? out : resolve(process.cwd(), out);
  return extname(abs).toLowerCase() === `.${ext}` ? abs : join(abs, named);
}

/** Build a throwaway artifact, drive the browser, and write the export. */
export async function exportDeck(
  input: string,
  options: ExportOptions,
): Promise<string[]> {
  if (options.steps && options.format !== 'pdf') {
    throw new StepsFormatError(
      '--steps (one page per step) needs --format pdf; PNG and PPTX export the final state of each slide',
      { input },
    );
  }
  const source = readFileSync(input, 'utf8');
  const deck = parse(source);
  const total = deck.slides.length;
  const aspect =
    typeof deck.frontmatter.aspect === 'number' && deck.frontmatter.aspect > 0
      ? deck.frontmatter.aspect
      : DEFAULT_ASPECT;
  const scale = options.scale && options.scale > 0 ? options.scale : 1;

  const workDir = mkdtempSync(join(tmpdir(), 'emiljs-export-'));
  try {
    // PNG/PPTX read the on-screen scroll DOM; PDF uses the print path (Phase 3).
    const mode = options.format === 'pdf' ? 'print' : 'scroll';
    const fetchedFonts = options.fetchFonts
      ? await fetchProviderFonts(deck)
      : undefined;
    const artifact = build(input, {
      out: workDir,
      mode,
      theme: options.theme,
      fetchedFonts,
      highlighter: await loadHighlighter(
        deck.frontmatter,
        source,
        dirname(resolve(input)),
      ),
      extensions: (
        await loadExtensions({
          entries: deck.frontmatter.extensions,
          deckDir: dirname(resolve(input)),
          frontmatter: deck.frontmatter as Record<string, unknown>,
          skipThirdParty: options.extensions === false,
        })
      ).registry,
    });
    const url = pathToFileURL(artifact).href;

    const driver =
      options.driver ?? puppeteerDriver({ browserPath: options.browser });
    const slides = parseRange(options.range, total);

    return await driver.withPage(url, async (page) => {
      // A social card (`--og-image`) takes precedence over `--format`.
      if (options.ogImage != null && options.ogImage !== false) {
        const slide = resolveOgSlide(options.ogImage);
        if (slide == null)
          throw new InvalidOgImageError(
            `Invalid --og-image: ${String(options.ogImage)}`,
            { input },
          );
        const outFile = resolveOgOut(options.out);
        mkdirSync(dirname(outFile), { recursive: true });
        return exportOg(page, ogParams(slide, outFile));
      }
      switch (options.format) {
        case 'png': {
          // PNG writes one file per slide, so `--out` names a directory.
          const outDir = options.out ?? process.cwd();
          mkdirSync(outDir, { recursive: true });
          return exportPng(page, { slides, aspect, scale, outDir });
        }
        case 'pdf': {
          // PDF is a single file; `--out` may name it or a directory.
          const outFile = resolveFileOut(options.out, input, 'pdf');
          mkdirSync(dirname(outFile), { recursive: true });
          const stepsJs = options.steps ? getAssets().stepsJs?.() : undefined;
          if (options.steps && !stepsJs) {
            throw new StepsFormatError(
              '--steps needs the runtime step helpers, which this build does not carry',
              { input },
            );
          }
          return exportPdf(page, { slides, outFile, stepsJs });
        }
        case 'pptx': {
          // PPTX is a single file; `--out` may name it or a directory.
          const outFile = resolveFileOut(options.out, input, 'pptx');
          mkdirSync(dirname(outFile), { recursive: true });
          return exportPptx(page, {
            slides,
            aspect,
            outFile,
            declaredFonts: (deck.frontmatter.fonts ?? []).map((f) => f.family),
          });
        }
        default:
          throw new MissingFormatError(
            `export requires --format pdf|png|pptx or --og-image (got ${String(
              options.format,
            )})`,
          );
      }
    });
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

/** Card geometry for a chosen slide, at the default social dimensions. */
function ogParams(slide: number, outFile: string): OgExportParams {
  return {
    slide,
    width: OG_DEFAULTS.width,
    height: OG_DEFAULTS.height,
    outFile,
  };
}

/** Resolve the social-card output path: a `.png` file, or a dir for `og-image.png`. */
function resolveOgOut(out: string | undefined): string {
  if (!out) return resolve(process.cwd(), OG_DEFAULTS.file);
  const abs = isAbsolute(out) ? out : resolve(process.cwd(), out);
  return extname(abs).toLowerCase() === '.png'
    ? abs
    : join(abs, OG_DEFAULTS.file);
}

/**
 * Render the social card for an already-built artifact (used by `build` when
 * `ogImage` is requested). The card lands next to the build as `og-image.png`,
 * matching the `<meta og:image>` the build injected. Browser import is lazy —
 * this is only reached when a card was asked for.
 */
export async function generateOgImage(
  builtHtml: string,
  opts: { slide: number; browser?: string; driver?: BrowserDriver },
): Promise<string> {
  const url = pathToFileURL(builtHtml).href;
  const driver = opts.driver ?? puppeteerDriver({ browserPath: opts.browser });
  const outFile = join(dirname(builtHtml), OG_DEFAULTS.file);
  await driver.withPage(url, (page) =>
    exportOg(page, ogParams(opts.slide, outFile)),
  );
  return outFile;
}
