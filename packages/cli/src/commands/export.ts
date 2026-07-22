/**
 * `emiljs export` — snapshot a built deck to PDF/PNG/PPTX via a user-provided
 * browser (Stage 3, M3.b/M3.c). The command builds a throwaway artifact in the
 * mode each format needs, resolves a `BrowserDriver`, and dispatches. Phase 2
 * lands the scaffold + PNG; PDF (Phase 3) and PPTX (Phase 4) follow.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from '@emiljs/core';
import { build } from './build.js';
import { type BrowserDriver } from '../export/browser.js';
import { puppeteerDriver } from '../export/driver-puppeteer.js';
import { exportPng } from '../export/png.js';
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
    const outDir = options.out ?? process.cwd();
    mkdirSync(outDir, { recursive: true });

    return await driver.withPage(url, async (page) => {
      switch (options.format) {
        case 'png':
          return exportPng(page, {
            slides: parseRange(options.range, total),
            aspect,
            scale,
            outDir,
          });
        case 'pdf':
          throw new Error('PDF export lands in Stage 3 Phase 3.');
        case 'pptx':
          throw new Error('PPTX export lands in Stage 3 Phase 4.');
        default:
          throw new Error(`Unknown export format: ${String(options.format)}`);
      }
    });
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}
