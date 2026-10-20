import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import { describe, expect, test, vi } from 'vitest';
import { exportDeck } from '../src/commands/export.js';
import { buildPptx } from '../src/export/pptx.js';
import type { MeasuredSlide } from '../src/export/measure.js';
import { baseCssPath, runtimeBundlePath } from '../src/paths.js';
import { tryPlaywrightDriver } from './helpers/playwright-driver.js';

/** A 1×1 transparent PNG, for image blocks that must map to picture shapes. */
const PNG_1PX =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

/** Read a slide's XML out of the generated `.pptx` (a zip of OOXML parts). */
function readPptx(file: string): Record<string, string> {
  const entries = unzipSync(new Uint8Array(readFileSync(file)));
  const out: Record<string, string> = {};
  const dec = new TextDecoder();
  for (const [name, bytes] of Object.entries(entries)) {
    if (name.endsWith('.xml')) out[name] = dec.decode(bytes);
  }
  return out;
}

function slideXmls(xml: Record<string, string>): string[] {
  return Object.keys(xml)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((n) => xml[n]!);
}

const style = {
  fontSizePx: 32,
  color: 'rgb(17, 17, 17)',
  fontFamily: '"Inter", sans-serif',
  fontWeight: '700',
  fontStyle: 'normal',
  textAlign: 'left',
};

// A canned measurement (no browser): slide 1 has two text blocks + an image,
// slide 2 is text-only. Blocks sit at 96px multiples so the px→EMU mapping is
// exact (96px = 1in = 914400 EMU) and easy to assert.
const MEASURED: MeasuredSlide[] = [
  {
    index: 1,
    width: 1280,
    height: 720,
    background: 'rgb(255, 0, 0)',
    blocks: [
      {
        kind: 'text',
        rect: { x: 96, y: 96, width: 960, height: 96 },
        text: 'Chart Title',
        style,
      },
      {
        kind: 'text',
        rect: { x: 96, y: 288, width: 960, height: 192 },
        text: 'Body paragraph text.',
        style,
      },
      {
        kind: 'image',
        rect: { x: 192, y: 480, width: 192, height: 96 },
        src: PNG_1PX,
      },
    ],
  },
  {
    index: 2,
    width: 1280,
    height: 720,
    blocks: [
      {
        kind: 'text',
        rect: { x: 96, y: 96, width: 960, height: 96 },
        text: 'Second slide',
        style,
      },
    ],
  },
];

describe('buildPptx (browser-free) — the editability gate', () => {
  test('maps blocks to native text + picture shapes, not one image per slide', async () => {
    const out = mkdtempSync(join(tmpdir(), 'emiljs-pptx-'));
    const file = join(out, 'deck.pptx');
    await buildPptx(MEASURED, { aspect: 16 / 9, outFile: file });

    const xml = readPptx(file);

    // Slide size is the exact 16:9 EMU box (9525 EMU/px × 1280 = 12192000),
    // proving the coordinate basis (decision 6), not pptxgenjs's 10in default.
    expect(xml['ppt/presentation.xml']).toContain('cx="12192000"');
    expect(xml['ppt/presentation.xml']).toContain('cy="6858000"');

    const slides = slideXmls(xml);
    expect(slides).toHaveLength(2);

    const [s1, s2] = slides;
    // Text stayed text: the headings appear inside text runs (<a:t>).
    expect(s1).toContain('<a:t>Chart Title</a:t>');
    expect(s1).toContain('<a:t>Body paragraph text.</a:t>');
    expect(s2).toContain('<a:t>Second slide</a:t>');

    // The image stayed an image: exactly one picture shape on slide 1, none on
    // slide 2 — never a single full-slide screenshot of the whole slide.
    expect(s1!.match(/<p:pic>/g) ?? []).toHaveLength(1);
    expect(s2).not.toContain('<p:pic>');

    // Text shapes coexist with the picture (both shape kinds present).
    expect(s1!.match(/<p:sp>/g)?.length ?? 0).toBeGreaterThanOrEqual(2);

    // px→EMU is exact: a block at x=96px maps to 914400 EMU (1in).
    expect(s1).toContain('<a:off x="914400" y="914400"/>');
  });
});

describe('buildPptx speaker notes (SPEC A42)', () => {
  test('a slide has its own notes as PowerPoint notes, and only it', async () => {
    const out = mkdtempSync(join(tmpdir(), 'emiljs-pptx-'));
    const file = join(out, 'deck.pptx');
    const slides: MeasuredSlide[] = [
      { ...MEASURED[0]!, notes: 'Say this first.\n\n- Mention the benchmark' },
      MEASURED[1]!,
    ];
    await buildPptx(slides, { aspect: 16 / 9, outFile: file });

    const xml = readPptx(file);
    const withText = Object.keys(xml).filter(
      (n) =>
        /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(n) &&
        xml[n]!.includes('Say this first.'),
    );
    // Exactly one notes part carries them (pptxgenjs writes an empty one for
    // every other slide), and it is the first slide's.
    expect(withText).toEqual(['ppt/notesSlides/notesSlide1.xml']);
    expect(xml[withText[0]!]).toContain('Mention the benchmark');
    // Notes are not slide content.
    expect(slideXmls(xml).join('')).not.toContain('Say this first.');
  });
});

describe('buildPptx fonts (issue #227)', () => {
  const deckWithFont = (fontFamily: string, text = 'Hi'): MeasuredSlide[] => [
    {
      index: 1,
      width: 1280,
      height: 720,
      blocks: [
        {
          kind: 'text',
          rect: { x: 96, y: 96, width: 960, height: 96 },
          text,
          style: { ...style, fontFamily },
        },
      ],
    },
  ];

  async function build(
    slides: MeasuredSlide[],
    declaredFonts?: string[],
  ): Promise<{ xml: string; warnings: string[] }> {
    const out = mkdtempSync(join(tmpdir(), 'emiljs-pptx-'));
    const file = join(out, 'deck.pptx');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await buildPptx(slides, { aspect: 16 / 9, outFile: file, declaredFonts });
      return {
        xml: slideXmls(readPptx(file))[0]!,
        warnings: warn.mock.calls.map(([m]) => String(m)),
      };
    } finally {
      warn.mockRestore();
    }
  }

  test('writes a standard typeface from the stack, not the web font', async () => {
    const { xml } = await build(deckWithFont("'Fraunces', Georgia, serif"));
    expect(xml).toContain('typeface="Georgia"');
    expect(xml).not.toContain('Fraunces');
  });

  test('warns, once per family, when a declared font is swapped out', async () => {
    const slides = deckWithFont('Inter, sans-serif');
    slides.push(...deckWithFont('Inter, sans-serif', 'Again'));
    const { xml, warnings } = await build(slides, ['Inter']);
    expect(xml).toContain('typeface="Calibri"');
    const fontWarnings = warnings.filter((m) => m.includes('"Inter"'));
    expect(fontWarnings).toEqual([
      'PPTX: font "Inter" is not a standard PowerPoint font, using "Calibri" instead.',
    ]);
  });

  test('does not warn when the swapped font was not declared in fonts:', async () => {
    const { warnings } = await build(deckWithFont('Inter, sans-serif'), []);
    expect(warnings.some((m) => m.includes('standard PowerPoint font'))).toBe(
      false,
    );
  });

  test('does not warn when a declared font was never actually used', async () => {
    const { warnings } = await build(deckWithFont('Georgia, serif'), ['Inter']);
    expect(warnings.some((m) => m.includes('standard PowerPoint font'))).toBe(
      false,
    );
  });
});

// Browser smoke: measure a real render end-to-end and assert the same gate.
const built = existsSync(baseCssPath()) && existsSync(runtimeBundlePath());
const fixture = fileURLToPath(
  new URL('./fixtures/pptx-deck.md', import.meta.url),
);

describe('exportDeck (pptx)', () => {
  test('exports editable shapes from a real render, honoring --range', async () => {
    if (!built || !existsSync(fixture)) return;
    const driver = await tryPlaywrightDriver();
    if (!driver) return; // Playwright/Chromium not available; skip.

    const out = mkdtempSync(join(tmpdir(), 'emiljs-pptx-smoke-'));
    const written = await exportDeck(fixture, {
      format: 'pptx',
      out: join(out, 'deck.pptx'),
      driver,
    });
    expect(written).toEqual([join(out, 'deck.pptx')]);

    const slides = slideXmls(readPptx(written[0]!));
    expect(slides).toHaveLength(2);
    // Slide 1 carries real text runs and its image as a picture shape…
    expect(slides[0]).toContain('<a:t>');
    expect(slides[0]!.match(/<p:pic>/g) ?? []).toHaveLength(1);
    // …and it is not one full-slide image (text shapes are present too).
    expect(slides[0]).toContain('<p:sp>');

    const ranged = await exportDeck(fixture, {
      format: 'pptx',
      out: join(out, 'range.pptx'),
      range: '2',
      driver,
    });
    expect(slideXmls(readPptx(ranged[0]!))).toHaveLength(1);
  }, 60_000);

  test('speaker notes land in the PowerPoint notes, not on the slide (SPEC A42)', async () => {
    if (!built) return;
    const driver = await tryPlaywrightDriver();
    if (!driver) return;

    const dir = mkdtempSync(join(tmpdir(), 'emiljs-pptx-notes-'));
    const deck = join(dir, 'deck.md');
    writeFileSync(
      deck,
      '# First\n\nVisible body.\n\n::: notes\nSpeak **slowly** here.\n\n- Then pause\n:::\n\n***\n\n# Second\n',
    );
    const written = await exportDeck(deck, {
      format: 'pptx',
      out: join(dir, 'deck.pptx'),
      driver,
    });

    const xml = readPptx(written[0]!);
    const note = xml['ppt/notesSlides/notesSlide1.xml']!;
    expect(note).toContain('Speak slowly here.');
    expect(note).toContain('- Then pause');
    const slides = slideXmls(xml).join('');
    expect(slides).toContain('Visible body.');
    expect(slides).not.toContain('Speak');
    expect(slides).not.toContain('pause');
  }, 60_000);
});
