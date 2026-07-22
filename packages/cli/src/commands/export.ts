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
import { exportPdf } from '../export/pdf.js';
import { exportPng } from '../export/png.js';
import { exportPptx } from '../export/pptx.js';
import { parseRange } from '../export/range.js';

export type ExportFormat = 'pdf' | 'png' | 'pptx';

export interface ExportOptions {
  format: ExportFormat;
  out?: string;
  range?: string;
  scale?: number;
  /** Explicit browser executable path (else discovered / from env). */
  browser?: string;
  theme?: string;
  /** Override the driver (tests inject a Playwright-backed one). */
  driver?: BrowserDriver;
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
  const deck = parse(readFileSync(input, 'utf8'));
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
    const artifact = build(input, { out: workDir, mode, theme: options.theme });
    const url = pathToFileURL(artifact).href;

    const driver =
      options.driver ?? puppeteerDriver({ browserPath: options.browser });
    const slides = parseRange(options.range, total);

    return await driver.withPage(url, async (page) => {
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
          return exportPdf(page, { slides, outFile });
        }
        case 'pptx': {
          // PPTX is a single file; `--out` may name it or a directory.
          const outFile = resolveFileOut(options.out, input, 'pptx');
          mkdirSync(dirname(outFile), { recursive: true });
          return exportPptx(page, { slides, aspect, outFile });
        }
        default:
          throw new Error(`Unknown export format: ${String(options.format)}`);
      }
    });
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}
