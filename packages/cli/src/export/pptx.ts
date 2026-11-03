/**
 * PPTX export (Stage 3, M3.c): coordinate mapping, not screenshots — the
 * load-bearing gate. The fixed canvas maps 1:1 onto PowerPoint's absolutely-
 * positioned-shapes-in-EMU model, so each measured block becomes a native
 * shape: text stays text (`addText`), images stay images (`addImage`). We
 * never rasterize a slide into one picture (plan decision 6/9).
 *
 * px → EMU is exact: the 1280px 16:9 canvas is 13.333in wide, i.e. 9525 EMU/px
 * at 96 DPI. pptxgenjs takes inches, so `inches = px / 96`; the mapping is
 * derived from the basis, never a hardcoded constant that breaks off-default.
 *
 * Scope is the floor: block-level text + images + background, roughly
 * positioned. Inline-run formatting, CSS effects, tables/SVG/code highlighting,
 * and non-16:9 precision are documented, flagged limitations (decision 9), not
 * blockers — buildPptx emits a one-time notice so the gap is honest.
 */
import { fileURLToPath } from 'node:url';
import type { Block, MeasuredSlide, TextStyle } from './measure.js';
import { measureSlides } from './measure.js';
import { pptxFont } from './pptxFonts.js';
import { CANVAS_BASIS } from './png.js';
import type { ExportPage } from './browser.js';

/** Physical DPI of the authoring canvas (basis px → CSS in). */
const PX_PER_IN = 96;

// pptxgenjs's default export merges a class with a namespace, which drops its
// construct signature and instance type under NodeNext. Rather than fight the
// upstream typings, describe the small surface we use and cast to it.
type Align = 'left' | 'center' | 'right' | 'justify';
interface Pos {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface TextOpts extends Pos {
  fontSize: number;
  color: string;
  bold: boolean;
  italic: boolean;
  align: Align;
  fontFace?: string;
  valign: 'top';
  margin: number;
}
interface ImageOpts extends Pos {
  data?: string;
  path?: string;
}
interface PptxSlide {
  addText(text: string, opts: TextOpts): void;
  addImage(opts: ImageOpts): void;
  addNotes(notes: string): void;
  background?: { color: string };
}
interface Pptx {
  defineLayout(o: { name: string; width: number; height: number }): void;
  layout: string;
  addSlide(): PptxSlide;
  writeFile(o: { fileName: string }): Promise<string>;
}

/**
 * Load pptxgenjs on first use, not at import time. It pulls in jszip, which
 * Playwright's module loader rejects ("Unexpected module status 3"), so a
 * static import made every `import ... from '@emiljs/cli'` in a Playwright
 * worker crash (issue #512). It is also only needed by `export --format pptx`,
 * so this keeps it off the startup path of every other command.
 */
async function loadPptxGenJS(): Promise<new () => Pptx> {
  const mod = await import('pptxgenjs');
  return mod.default as unknown as new () => Pptx;
}

export interface PptxExportParams {
  /** 1-based slide numbers to export (from `parseRange`). */
  slides: number[];
  /** Canvas aspect ratio (width/height); default 16:9. */
  aspect: number;
  /** Absolute path of the `.pptx` file to write. */
  outFile: string;
  /** Families the deck declares in `fonts:`; swapping one for a standard font warns. */
  declaredFonts?: readonly string[];
}

/** Measure the built artifact and assemble a PPTX of editable shapes. */
export async function exportPptx(
  page: ExportPage,
  params: PptxExportParams,
): Promise<string[]> {
  const measured = await measureSlides(page, {
    slides: params.slides,
    aspect: params.aspect,
  });
  await buildPptx(measured, {
    aspect: params.aspect,
    outFile: params.outFile,
    declaredFonts: params.declaredFonts,
  });
  return [params.outFile];
}

export interface BuildPptxParams {
  aspect: number;
  outFile: string;
  declaredFonts?: readonly string[];
}

/**
 * Assemble a PPTX from already-measured slides (no browser). Split out so the
 * mapping is unit-testable against a fixed measurement fixture (plan §Testing).
 */
export async function buildPptx(
  slides: MeasuredSlide[],
  params: BuildPptxParams,
): Promise<string> {
  noteLimitations();

  const PptxGenJS = await loadPptxGenJS();
  const pptx = new PptxGenJS();
  const width = CANVAS_BASIS / PX_PER_IN;
  const height = CANVAS_BASIS / params.aspect / PX_PER_IN;
  // A custom layout so the slide is the exact deck box (13.333×7.5in at 16:9),
  // giving the clean 9525 EMU/px mapping rather than pptxgenjs's 10in default.
  pptx.defineLayout({ name: 'EMILJS', width, height });
  pptx.layout = 'EMILJS';

  // PowerPoint cannot ship the deck's web fonts, so each text block's stack is
  // mapped to a standard Office face. Only a font the author *declared* in
  // `fonts:` warns (once) when it is swapped out: a theme's own stack naming an
  // uninstalled face is not something the author chose or can act on.
  const declared = new Set(
    (params.declaredFonts ?? []).map((f) => f.toLowerCase()),
  );
  const warned = new Set<string>();
  const faceFor = (stack: string): string | undefined => {
    const font = pptxFont(stack);
    if (
      font?.replaced &&
      declared.has(font.replaced.toLowerCase()) &&
      !warned.has(font.replaced)
    ) {
      warned.add(font.replaced);
      console.warn(
        `PPTX: font "${font.replaced}" is not a standard PowerPoint font, ` +
          `using "${font.face}" instead.`,
      );
    }
    return font?.face;
  };

  for (const s of slides) {
    const slide = pptx.addSlide();
    const bg = rgbToHex(s.background);
    if (bg) slide.background = { color: bg };
    // The slide's speaker notes (SPEC A42) become PowerPoint's own notes.
    if (s.notes) slide.addNotes(s.notes);

    for (const block of s.blocks) {
      const pos = {
        x: block.rect.x / PX_PER_IN,
        y: block.rect.y / PX_PER_IN,
        w: block.rect.width / PX_PER_IN,
        h: block.rect.height / PX_PER_IN,
      };
      if (block.kind === 'text') {
        slide.addText(block.text, {
          ...pos,
          ...textOptions(block.style, faceFor(block.style.fontFamily)),
          valign: 'top',
          margin: 0,
        });
      } else {
        addImageBlock(slide, block, pos);
      }
    }
  }

  return pptx.writeFile({ fileName: params.outFile });
}

/** Map measured CSS text styling to pptxgenjs text options. */
function textOptions(
  style: TextStyle,
  fontFace: string | undefined,
): {
  fontSize: number;
  color: string;
  bold: boolean;
  italic: boolean;
  align: Align;
  fontFace?: string;
} {
  return {
    // CSS px are 96 DPI; PowerPoint font size is in points (72/in) → px × 0.75.
    fontSize: +(style.fontSizePx * 0.75).toFixed(1),
    color: rgbToHex(style.color) ?? '000000',
    bold: Number(style.fontWeight) >= 600,
    italic: style.fontStyle === 'italic',
    align: mapAlign(style.textAlign),
    fontFace,
  };
}

/** Add an image block as a picture shape (data URI or a resolvable file path). */
function addImageBlock(
  slide: PptxSlide,
  block: Block & { kind: 'image' },
  pos: Pos,
) {
  if (block.src.startsWith('data:')) {
    slide.addImage({ data: block.src, ...pos });
  } else if (block.src.startsWith('file:')) {
    slide.addImage({ path: fileURLToPath(block.src), ...pos });
  } else if (/^https?:/.test(block.src)) {
    slide.addImage({ path: block.src, ...pos });
  } else {
    console.warn(`PPTX: skipped image with unsupported source (${block.src}).`);
  }
}

function mapAlign(align: string): 'left' | 'center' | 'right' | 'justify' {
  switch (align) {
    case 'center':
      return 'center';
    case 'right':
    case 'end':
      return 'right';
    case 'justify':
      return 'justify';
    default:
      return 'left';
  }
}

/** Convert a CSS `rgb(...)`/`rgba(...)` color to a bare `RRGGBB` hex, or null. */
function rgbToHex(color: string | undefined): string | null {
  if (!color) return null;
  const m = color.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const parts = m[1]!.split(',').map((p) => p.trim());
  const a = parts[3] === undefined ? 1 : parseFloat(parts[3]);
  if (a === 0) return null; // fully transparent → no fill
  const hex = parts
    .slice(0, 3)
    .map((p) =>
      Math.max(0, Math.min(255, Math.round(parseFloat(p))))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
  return hex.toUpperCase();
}

let noted = false;
/** Emit a one-time honesty notice about the PPTX fidelity floor (decision 9). */
function noteLimitations(): void {
  if (noted) return;
  noted = true;
  console.warn(
    'PPTX export maps block-level text + images at the floor (editable ' +
      'shapes). Inline-run formatting, CSS effects (gradients/shadows/' +
      'transforms), tables/SVG/code highlighting, and non-16:9 precision are ' +
      'not yet mapped — see the tracked fidelity limitations.',
  );
}
