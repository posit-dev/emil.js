/**
 * The current slide's viewport rect and size in canvas units, for chrome drawn
 * over the canvas (rulers, grid; issue #147). Re-measured on mount, slide
 * change and layout change, never on a hot path: `CanvasViewport` dispatches a
 * synthetic window `resize` on every zoom/pan, so that is the one signal this
 * needs besides the slide's own `ResizeObserver`.
 */
import { useLayoutEffect, useState } from 'react';
import { findSlideEl, type CanvasUnits, type Rect } from '@emiljs/editor';

const FALLBACK_BASIS = 1280;
const FALLBACK_ASPECT = 16 / 9;

/**
 * The slide's size in canvas units: `--emiljs-basis` wide and `basis / aspect`
 * tall. Falls back to the stock 1280x720 canvas when the custom properties
 * can't be read (or aren't pixel lengths, as in print's inch basis).
 */
export function readCanvasUnits(el: Element | null): CanvasUnits {
  const style = el ? getComputedStyle(el) : null;
  const basis = parseFloat(style?.getPropertyValue('--emiljs-basis') ?? '');
  const aspect = parseFloat(style?.getPropertyValue('--emiljs-aspect') ?? '');
  const w = basis > 0 ? basis : FALLBACK_BASIS;
  const a = aspect > 0 ? aspect : FALLBACK_ASPECT;
  return { w, h: w / a };
}

export interface SlideGeometry {
  rect: Rect;
  canvas: CanvasUnits;
}

export function useSlideRect(
  rootEl: HTMLElement | null,
  slideId: string | undefined,
  enabled = true,
): SlideGeometry | null {
  const [geometry, setGeometry] = useState<SlideGeometry | null>(null);

  useLayoutEffect(() => {
    const slideEl =
      enabled && slideId !== undefined ? findSlideEl(rootEl, slideId) : null;
    if (!slideEl) {
      setGeometry(null);
      return;
    }
    function measure(): void {
      const r = slideEl!.getBoundingClientRect();
      const canvas = readCanvasUnits(slideEl);
      setGeometry((prev) =>
        prev &&
        prev.rect.left === r.left &&
        prev.rect.top === r.top &&
        prev.rect.width === r.width &&
        prev.rect.height === r.height &&
        prev.canvas.w === canvas.w &&
        prev.canvas.h === canvas.h
          ? prev
          : {
              rect: {
                left: r.left,
                top: r.top,
                width: r.width,
                height: r.height,
              },
              canvas,
            },
      );
    }
    measure();
    const stops: Array<() => void> = [];
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(slideEl);
      stops.push(() => ro.disconnect());
    }
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    stops.push(() => window.removeEventListener('resize', measure));
    stops.push(() => window.removeEventListener('scroll', measure, true));
    return () => stops.forEach((stop) => stop());
  }, [rootEl, slideId, enabled]);

  return geometry;
}
