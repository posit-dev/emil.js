/**
 * Issue #151: where a file dropped onto the canvas should land. Pure
 * arithmetic over viewport rects, so it works against whatever transform the
 * slide currently has (the rect is measured from the rendered slide, never
 * assumed to be 1:1 with canvas units), and #131's zoom/pan inherits it as is.
 */
import type { Box, Rect } from '@emiljs/editor';

/** The widest a dropped image starts out, as a percent of the slide width. */
const MAX_W = 40;
/** The tallest a dropped image starts out, as a percent of the slide height. */
const MAX_H = 60;
/** The natural size assumed when the image can't be measured. */
const FALLBACK_ASPECT = 4 / 3;
/** How far (percent of the slide) each further file in one drop shifts. */
export const DROP_CASCADE_PERCENT = 3;

const round = (n: number): number => Math.round(n * 100) / 100;

/** Is the viewport point inside `slide`? A drop in the letterboxing around the slide is not. */
export function pointInRect(
  slide: Rect,
  clientX: number,
  clientY: number,
): boolean {
  return (
    slide.width > 0 &&
    slide.height > 0 &&
    clientX >= slide.left &&
    clientX <= slide.left + slide.width &&
    clientY >= slide.top &&
    clientY <= slide.top + slide.height
  );
}

/**
 * The box for the `n`th (0-based) image of a drop at viewport point
 * (`clientX`, `clientY`): the image's natural aspect ratio fitted inside
 * `MAX_W` x `MAX_H` percent, centered on the drop point, nudged by
 * `DROP_CASCADE_PERCENT` per earlier file, and kept on the slide.
 * `aspect` is natural width over height, or null when unknown.
 */
export function dropBox(
  slide: Rect,
  clientX: number,
  clientY: number,
  aspect: number | null,
  n = 0,
): Box {
  const ratio =
    aspect && Number.isFinite(aspect) && aspect > 0 ? aspect : FALLBACK_ASPECT;
  // A percent of the slide's width and of its height are different lengths,
  // so the height in percent is the width's, scaled by the slide's own shape.
  const slideShape = slide.width / slide.height;
  let w = MAX_W;
  let h = (w * slideShape) / ratio;
  if (h > MAX_H) {
    h = MAX_H;
    w = (h * ratio) / slideShape;
  }
  const px = ((clientX - slide.left) / slide.width) * 100;
  const py = ((clientY - slide.top) / slide.height) * 100;
  const shift = n * DROP_CASCADE_PERCENT;
  const x = Math.min(Math.max(0, px - w / 2 + shift), 100 - w);
  const y = Math.min(Math.max(0, py - h / 2 + shift), 100 - h);
  return { x: round(x), y: round(y), w: round(w), h: round(h), r: 0 };
}

/** An image file's natural width over height, or null when it can't be decoded (or there is no decoder, as in tests). */
export async function imageAspect(file: File): Promise<number | null> {
  if (typeof createImageBitmap !== 'function') return null;
  try {
    const bitmap = await createImageBitmap(file);
    const aspect = bitmap.height > 0 ? bitmap.width / bitmap.height : null;
    bitmap.close();
    return aspect;
  } catch {
    return null;
  }
}
