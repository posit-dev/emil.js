import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import {
  NoBrowserError,
  resolveBrowserPath,
  type ExportPage,
} from '../src/export/browser.js';
import { exportDeck } from '../src/commands/export.js';
import { exportPdf } from '../src/export/pdf.js';
import { exportPng } from '../src/export/png.js';
import { baseCssPath, runtimeBundlePath } from '../src/paths.js';
import { tryPlaywrightDriver } from './helpers/playwright-driver.js';

// Browser-free: the discovery/error path needs no browser and always runs.
describe('resolveBrowserPath', () => {
  test('an explicit path that does not exist throws NoBrowserError', () => {
    expect(() => resolveBrowserPath('/no/such/browser')).toThrow(
      NoBrowserError,
    );
  });

  test('EMILJS_BROWSER is honored when the file exists', () => {
    const self = fileURLToPath(import.meta.url);
    const prev = process.env.EMILJS_BROWSER;
    process.env.EMILJS_BROWSER = self;
    try {
      expect(resolveBrowserPath()).toBe(self);
    } finally {
      if (prev === undefined) delete process.env.EMILJS_BROWSER;
      else process.env.EMILJS_BROWSER = prev;
    }
  });
});

// Browser-free: the exporters drive an `ExportPage` seam, so a fake page lets
// us assert the print/DSR wiring without a real browser.
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46]; // "%PDF"
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47];

describe('exportPdf (browser-free)', () => {
  test('prints with CSS page size + backgrounds and writes one file', async () => {
    const pdfCalls: Array<Record<string, unknown> | undefined> = [];
    let pruned = false;
    const page: ExportPage = {
      setViewport: async () => {},
      screenshot: async () => new Uint8Array(PNG_MAGIC),
      pdf: async (o) => {
        pdfCalls.push(o);
        return new Uint8Array(PDF_MAGIC);
      },
      // The range-prune step runs its DOM fn in the browser; browser-free we
      // only record that it fired (real pruning is covered by the smoke).
      evaluate: async () => {
        pruned = true;
        return undefined as never;
      },
    };

    const out = mkdtempSync(join(tmpdir(), 'emiljs-pdf-'));
    const file = join(out, 'deck.pdf');
    const written = await exportPdf(page, { slides: [1, 2], outFile: file });

    expect(written).toEqual([file]);
    expect(pruned).toBe(true);
    expect(pdfCalls).toEqual([
      { printBackground: true, preferCSSPageSize: true },
    ]);
    expect([...readFileSync(file).subarray(0, 4)]).toEqual(PDF_MAGIC);
  });
});

describe('exportPng (browser-free)', () => {
  test('requests the output device pixel ratio from --scale', async () => {
    const viewports: Array<{ deviceScaleFactor?: number }> = [];
    let evalCall = 0;
    const rect = { x: 0, y: 0, width: 1280, height: 720 };
    const page: ExportPage = {
      setViewport: async (v) => {
        viewports.push(v);
      },
      screenshot: async () => new Uint8Array(PNG_MAGIC),
      pdf: async () => new Uint8Array(PDF_MAGIC),
      evaluate: async () => {
        // First call reports the slide count, the second returns the rects.
        evalCall += 1;
        return (evalCall === 1 ? 2 : [rect, rect]) as never;
      },
    };

    const out = mkdtempSync(join(tmpdir(), 'emiljs-png-scale-'));
    const written = await exportPng(page, {
      slides: [1, 2],
      aspect: 16 / 9,
      scale: 2,
      outDir: out,
    });

    expect(written).toHaveLength(2);
    // Every viewport set for the capture carries the requested DSR.
    expect(viewports.length).toBeGreaterThan(0);
    for (const v of viewports) expect(v.deviceScaleFactor).toBe(2);
  });
});

// Browser-gated PNG smoke: needs a built workspace + a Playwright Chromium.
const built = existsSync(baseCssPath()) && existsSync(runtimeBundlePath());
// deck-custom has four visually distinct slides — the fixture that catches the
// "slides past the first render blank/duplicated" scroll-container bug.
const refDeck = fileURLToPath(
  new URL('../../../examples/reference-deck/deck-custom.md', import.meta.url),
);

describe('exportDeck (png)', () => {
  test('renders every slide as a distinct, non-empty PNG (not just the first)', async () => {
    if (!built || !existsSync(refDeck)) return;
    const driver = await tryPlaywrightDriver();
    if (!driver) return; // Playwright/Chromium not available; skip.

    const out = mkdtempSync(join(tmpdir(), 'emiljs-png-'));
    const written = await exportDeck(refDeck, { format: 'png', out, driver });

    expect(written).toHaveLength(5);
    expect(written).toEqual([
      join(out, 'slide-1.png'),
      join(out, 'slide-2.png'),
      join(out, 'slide-3.png'),
      join(out, 'slide-4.png'),
      join(out, 'slide-5.png'),
    ]);

    const hashes = new Set<string>();
    for (const file of written) {
      const bytes = readFileSync(file);
      // Each is a real PNG…
      expect([...bytes.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
      hashes.add(createHash('sha256').update(bytes).digest('hex'));
    }
    // …and each slide is distinct: no blank/duplicated captures past slide 1.
    expect(hashes.size).toBe(5);
  }, 60_000);
});

/**
 * Extract the text layer of each PDF page as a normalized (lowercased,
 * whitespace-stripped, apostrophe-normalized) string. Text is only present
 * when the exporter kept text as text (not a rasterized page image); kerning
 * inserts stray spaces between glyphs, so stripping whitespace makes
 * substring matching robust. Apostrophe normalization matters because
 * markdown-it's typographer/smartquotes (Quarto-parity,
 * implementation/CONTENT-TYPES.md) render `'` as curly U+2019 in the deck's
 * HTML, and which glyph the PDF's font/cmap then extracts that back out as is
 * platform/font-dependent — observed both U+2019 (curly apostrophe, Linux CI)
 * and U+02BC (modifier letter apostrophe, macOS) for the exact same source
 * text — so every apostrophe-like codepoint collapses to a plain `'` before
 * comparing, rather than pinning one glyph.
 */
async function pdfPageTexts(bytes: Buffer): Promise<string[]> {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await getDocument({ data: new Uint8Array(bytes) }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const content = await (await doc.getPage(i)).getTextContent();
    const text = content.items
      .map((it) => ('str' in it ? it.str : ''))
      .join('');
    pages.push(text.replace(/\s+/g, '').replace(/[‘’ʼ]/g, "'").toLowerCase());
  }
  return pages;
}

// deck-custom's five slides, keyed by a distinctive heading token (normalized:
// lowercased, whitespace-stripped, apostrophes normalized to "'" — see
// pdfPageTexts).
const SLIDE_HEADINGS = [
  "auser'sowntheme",
  'layeringworkstoo',
  'afocusslide',
  'focus,butstylewins',
  'atheme-authoredcontent-roletoken',
];

describe('exportDeck (pdf)', () => {
  test('emits one text page per slide, in order, and honors --range', async () => {
    if (!built || !existsSync(refDeck)) return;
    const driver = await tryPlaywrightDriver();
    if (!driver) return; // Playwright/Chromium not available; skip.

    const out = mkdtempSync(join(tmpdir(), 'emiljs-pdf-smoke-'));

    const all = await exportDeck(refDeck, { format: 'pdf', out, driver });
    expect(all).toHaveLength(1);
    const allPdf = readFileSync(all[0]!);
    expect([...allPdf.subarray(0, 4)]).toEqual([0x25, 0x50, 0x44, 0x46]);

    const pages = await pdfPageTexts(allPdf);
    // One page per slide…
    expect(pages).toHaveLength(5);
    // …each carrying a real text layer (text stayed text, not a page image)…
    for (const p of pages) expect(p.length).toBeGreaterThan(0);
    // …with the correct slide's heading on the correct page, in order.
    pages.forEach((p, i) => expect(p).toContain(SLIDE_HEADINGS[i]));
    // Body content also carried through, not just headings.
    expect(pages[0]).toContain('./themes/brand.css');
    // No blank/duplicated pages.
    expect(new Set(pages).size).toBe(5);

    const ranged = await exportDeck(refDeck, {
      format: 'pdf',
      out: join(out, 'range.pdf'),
      range: '1-2',
      driver,
    });
    expect(ranged).toEqual([join(out, 'range.pdf')]);
    const rangedPages = await pdfPageTexts(readFileSync(ranged[0]!));
    // Only slides 1–2, still in order.
    expect(rangedPages).toHaveLength(2);
    expect(rangedPages[0]).toContain(SLIDE_HEADINGS[0]);
    expect(rangedPages[1]).toContain(SLIDE_HEADINGS[1]);
  }, 60_000);
});

describe.skipIf(!built)('exportDeck highlighting', () => {
  // A stub driver that captures the HTML artifact the export would load.
  async function artifactFor(frontmatter: string): Promise<string> {
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-export-hl-'));
    const input = join(dir, 'deck.md');
    writeFileSync(
      input,
      `---\n${frontmatter}\n---\n\n# Code\n\n\`\`\`js\nconst x = 1;\n\`\`\`\n`,
    );
    let html = '';
    const driver = {
      async withPage<T>(url: string): Promise<T> {
        html = readFileSync(fileURLToPath(url), 'utf8');
        throw new Error('stop');
      },
    };
    await exportDeck(input, { format: 'pdf', out: dir, driver }).catch(
      () => undefined,
    );
    return html;
  }

  test('is highlighted by default, and shiki-style and a dark theme pick the theme', async () => {
    expect(await artifactFor('title: T')).toContain('shiki github-light');
    expect(await artifactFor('shiki-style: github-dark')).toContain(
      'shiki github-dark',
    );
    expect(await artifactFor('theme: dark')).toContain('shiki github-dark');
    expect(await artifactFor('shiki: false')).not.toContain('class="shiki');
  });
});
