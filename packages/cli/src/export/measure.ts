/**
 * PPTX measurement (Stage 3, M3.c): read the built artifact's geometry in the
 * browser so the fixed canvas can be mapped 1:1 onto PowerPoint's absolutely-
 * positioned shapes (DESIGN 5.2). This is coordinate mapping, not layout
 * reconstruction — we measure what the deck already laid out.
 *
 * The canvas's fit-to-viewport `--emiljs-scale` is driven by viewport *width*
 * (`min(100vw/basis, …)`), so setting the viewport width to exactly the basis
 * pins the scale to 1 and `getBoundingClientRect` reports plain canvas pixels
 * — no scale to divide out (the same trick png.ts uses). Rects come back
 * relative to each slide's origin, in basis pixels; the caller converts px →
 * inches at 96 DPI.
 *
 * Scope is the floor (plan decision 9): block-level text + images + slide
 * background. Inline-run formatting, CSS effects, tables/SVG, and exotic blocks
 * are deferred fidelity work, not measured here.
 */
import type { ExportPage } from './browser.js';
import { CANVAS_BASIS } from './png.js';

/** A measured geometry box, in canvas (basis) pixels, relative to the slide. */
export interface BlockRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Computed text styling carried through to the PPTX text shape. */
export interface TextStyle {
  fontSizePx: number;
  /** CSS `rgb(...)`/`rgba(...)` color string. */
  color: string;
  fontFamily: string;
  fontWeight: string;
  fontStyle: string;
  textAlign: string;
}

export interface TextBlock {
  kind: 'text';
  rect: BlockRect;
  text: string;
  style: TextStyle;
}

export interface ImageBlock {
  kind: 'image';
  rect: BlockRect;
  /** Resolved image source (absolute `file:`/`http(s):` URL or `data:` URI). */
  src: string;
}

export type Block = TextBlock | ImageBlock;

export interface MeasuredSlide {
  /** 1-based slide number. */
  index: number;
  /** Slide box size in canvas pixels (basis × basis/aspect). */
  width: number;
  height: number;
  /** Computed `background-color` (`rgb(...)`), or `undefined` if transparent. */
  background?: string;
  blocks: Block[];
  /** The slide's speaker notes (SPEC A42) as plain text, blocks on their own lines; absent when it has none. */
  notes?: string;
}

export interface MeasureParams {
  /** 1-based slide numbers to keep (from `parseRange`). */
  slides: number[];
  /** Canvas aspect ratio (width/height); default 16:9. */
  aspect: number;
}

/** Measure the requested slides' block geometry from the built artifact. */
export async function measureSlides(
  page: ExportPage,
  params: MeasureParams,
): Promise<MeasuredSlide[]> {
  const slideHeight = Math.round(CANVAS_BASIS / params.aspect);

  // Neutralize the scroll container so slides stack in normal flow, and report
  // how many there are so the viewport can hold them all (see png.ts).
  const count = await page.evaluate<number>(() => {
    const container = document.querySelector('.emiljs');
    if (container instanceof HTMLElement) {
      container.style.height = 'auto';
      container.style.blockSize = 'auto';
      container.style.overflow = 'visible';
      container.style.scrollSnapType = 'none';
    }
    return document.querySelectorAll('.emiljs .slide').length;
  });

  // Width == basis pins --emiljs-scale to 1, so rects are plain canvas pixels.
  await page.setViewport({
    width: CANVAS_BASIS,
    height: Math.max(slideHeight, count * slideHeight),
    deviceScaleFactor: 1,
  });

  const all = await page.evaluate<MeasuredSlide[]>(() => {
    const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
    const slides = Array.from(document.querySelectorAll('.emiljs .slide'));
    return slides.map((slide, i) => {
      const sr = slide.getBoundingClientRect();
      const rel = (el: Element) => {
        const r = el.getBoundingClientRect();
        return {
          x: r.left - sr.left,
          y: r.top - sr.top,
          width: r.width,
          height: r.height,
        };
      };
      const blocks: Block[] = [];

      // Speaker notes (SPEC A42) are hidden, but `textContent` still counts
      // them, so they are read out here and kept out of the slide's own text.
      const withoutNotes = (el: Element): string => {
        const copy = el.cloneNode(true) as Element;
        for (const n of Array.from(copy.querySelectorAll('.emiljs-notes'))) {
          n.remove();
        }
        return copy.textContent ?? '';
      };
      const noteBlocks = Array.from(
        slide.querySelectorAll('.emiljs-notes'),
      ).map((aside) => {
        const copy = aside.cloneNode(true) as Element;
        for (const li of Array.from(copy.querySelectorAll('li'))) {
          li.prepend('- ');
        }
        const blocky =
          'p, li, h1, h2, h3, h4, h5, h6, pre, blockquote, dt, dd, tr';
        for (const el of Array.from(copy.querySelectorAll(blocky))) {
          el.append('\n');
        }
        for (const br of Array.from(copy.querySelectorAll('br'))) {
          br.replaceWith('\n');
        }
        return (copy.textContent ?? '')
          .replace(/[ \t]+/g, ' ')
          .replace(/ ?\n ?/g, '\n')
          .replace(/\n{2,}/g, '\n')
          .trim();
      });
      const notes = noteBlocks.filter(Boolean).join('\n\n');

      // Block-level text: each direct child carrying text becomes one shape.
      for (const child of Array.from(slide.children)) {
        const text = norm(withoutNotes(child));
        if (!text) continue;
        const st = getComputedStyle(child);
        blocks.push({
          kind: 'text',
          rect: rel(child),
          text,
          style: {
            fontSizePx: parseFloat(st.fontSize),
            color: st.color,
            fontFamily: st.fontFamily,
            fontWeight: st.fontWeight,
            fontStyle: st.fontStyle,
            textAlign: st.textAlign,
          },
        });
      }

      // Every image becomes a picture shape at its own measured box.
      for (const img of Array.from(slide.querySelectorAll('img'))) {
        blocks.push({
          kind: 'image',
          rect: rel(img),
          src: img.currentSrc || img.src,
        });
      }

      const bg = getComputedStyle(slide).backgroundColor;
      const transparent =
        !bg || bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)';
      return {
        index: i + 1,
        width: sr.width,
        height: sr.height,
        background: transparent ? undefined : bg,
        blocks,
        notes: notes || undefined,
      };
    });
  });

  const wanted = new Set(params.slides);
  return all.filter((s) => wanted.has(s.index));
}
