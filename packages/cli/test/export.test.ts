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
import {
  baseCssPath,
  runtimeBundlePath,
  stepsBundlePath,
} from '../src/paths.js';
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

  /** A fake page that records what the exporter evaluates and when it prints. */
  function recordingPage() {
    const log: string[] = [];
    const page: ExportPage = {
      setViewport: async () => {},
      screenshot: async () => new Uint8Array(PNG_MAGIC),
      pdf: async () => {
        log.push('pdf');
        return new Uint8Array(PDF_MAGIC);
      },
      evaluate: async (fn: unknown, arg?: unknown) => {
        log.push(typeof arg === 'string' ? `evaluate:${arg}` : 'evaluate');
        void fn;
        return undefined as never;
      },
    };
    return { page, log };
  }

  test('without --steps it only prunes: the step helpers are never loaded', async () => {
    const { page, log } = recordingPage();
    const out = mkdtempSync(join(tmpdir(), 'emiljs-pdf-'));
    await exportPdf(page, { slides: [1], outFile: join(out, 'a.pdf') });
    expect(log).toEqual(['evaluate', 'pdf']);
  });

  test('with --steps it prunes, loads the helpers, expands, and only then prints', async () => {
    const { page, log } = recordingPage();
    const out = mkdtempSync(join(tmpdir(), 'emiljs-pdf-'));
    await exportPdf(page, {
      slides: [1],
      outFile: join(out, 'a.pdf'),
      stepsJs: 'window.__emiljsSteps = {};',
    });
    expect(log).toEqual([
      'evaluate',
      'evaluate:window.__emiljsSteps = {};',
      'evaluate',
      'pdf',
    ]);
  });
});

describe('exportDeck --steps', () => {
  test('is refused for formats that cannot make a page per step', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-steps-fmt-'));
    const input = join(dir, 'deck.md');
    writeFileSync(input, '# One\n\n- A {.step}\n');
    for (const format of ['png', 'pptx'] as const) {
      await expect(
        exportDeck(input, { format, steps: true }),
      ).rejects.toMatchObject({ code: 'STEPS_NEEDS_PDF' });
    }
    await expect(exportDeck(input, { steps: true })).rejects.toMatchObject({
      code: 'STEPS_NEEDS_PDF',
    });
  });
});

describe('exportPng (browser-free)', () => {
  test('requests the output device pixel ratio from --scale', async () => {
    const viewports: Array<{ deviceScaleFactor?: number }> = [];
    const rect = { x: 0, y: 0, width: 1280, height: 720 };
    const page: ExportPage = {
      setViewport: async (v) => {
        viewports.push(v);
      },
      screenshot: async () => new Uint8Array(PNG_MAGIC),
      pdf: async () => new Uint8Array(PDF_MAGIC),
      // Every call after the container reset measures the slide being captured.
      evaluate: async () => rect as never,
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

// One page per step needs the built step helpers bundle as well.
const stepsBuilt = built && existsSync(stepsBundlePath());

// Slide 1: Alpha and Bravo share a number, Charlie follows (2 steps, 3 pages).
// Slide 2: one element over three steps (3 steps, 4 pages). Slide 3: no steps.
const STEPS_DECK = `# Slide One

- Alpha {.step at=1}
- Bravo {.step at=1}
- Charlie {.step}

***

# Slide Two

::: {.step count=3}
Multiblock
:::

***

# Slide Three

Plain text
`;

describe('exportDeck (pdf, one page per step)', () => {
  async function setup() {
    if (!stepsBuilt) return null;
    const driver = await tryPlaywrightDriver();
    if (!driver) return null; // Playwright/Chromium not available; skip.
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-pdf-steps-'));
    const input = join(dir, 'deck.md');
    writeFileSync(input, STEPS_DECK);
    return { driver, dir, input };
  }

  test('a slide with S steps is S + 1 pages, showing each state in order', async () => {
    const ctx = await setup();
    if (!ctx) return;
    const [file] = await exportDeck(ctx.input, {
      format: 'pdf',
      out: join(ctx.dir, 'steps.pdf'),
      steps: true,
      driver: ctx.driver,
    });
    const pages = await pdfPageTexts(readFileSync(file!));
    // 3 (two steps) + 4 (three steps) + 1 (none)
    expect(pages).toHaveLength(8);
    const [p1, p2, p3, q1, q2, q3, q4, last] = pages as [
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    // Slide one: base state, then Alpha and Bravo together, then Charlie.
    expect(p1).toContain('slideone');
    for (const word of ['alpha', 'bravo', 'charlie']) {
      expect(p1).not.toContain(word);
    }
    expect(p2).toContain('alpha');
    expect(p2).toContain('bravo');
    expect(p2).not.toContain('charlie');
    for (const word of ['alpha', 'bravo', 'charlie']) {
      expect(p3).toContain(word);
    }
    // Slide two: hidden at the base state, then shown on each of its steps.
    for (const page of [q1, q2, q3, q4]) expect(page).toContain('slidetwo');
    expect(q1).not.toContain('multiblock');
    for (const page of [q2, q3, q4]) expect(page).toContain('multiblock');
    // Slide three has no steps: one page, in place.
    expect(last).toContain('slidethree');
    expect(last).toContain('plaintext');
  }, 60_000);

  test('--range picks the slides first, then every state of each', async () => {
    const ctx = await setup();
    if (!ctx) return;
    const [file] = await exportDeck(ctx.input, {
      format: 'pdf',
      out: join(ctx.dir, 'range.pdf'),
      range: '2',
      steps: true,
      driver: ctx.driver,
    });
    const pages = await pdfPageTexts(readFileSync(file!));
    expect(pages).toHaveLength(4);
    for (const page of pages) expect(page).toContain('slidetwo');
  }, 60_000);

  test('the default export is unchanged: one page per slide, final state', async () => {
    const ctx = await setup();
    if (!ctx) return;
    const [file] = await exportDeck(ctx.input, {
      format: 'pdf',
      out: join(ctx.dir, 'plain.pdf'),
      driver: ctx.driver,
    });
    const pages = await pdfPageTexts(readFileSync(file!));
    expect(pages).toHaveLength(3);
    for (const word of ['alpha', 'bravo', 'charlie']) {
      expect(pages[0]).toContain(word);
    }
    expect(pages[1]).toContain('multiblock');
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

  test('is highlighted by default in both palettes, and the style option pins one theme', async () => {
    const both = 'shiki shiki-themes github-light github-dark';
    expect(await artifactFor('title: T')).toContain(both);
    expect(
      await artifactFor(
        'extensions:\n  - name: shiki\n    options:\n      style: github-dark',
      ),
    ).toContain('class="shiki github-dark"');
    // The PDF is the same artifact: a dark deck's color-scheme picks the palette.
    expect(await artifactFor('theme: dark')).toContain(both);
    expect(
      await artifactFor('extensions:\n  - name: shiki\n    enabled: false'),
    ).not.toContain('class="shiki');
  });
});
