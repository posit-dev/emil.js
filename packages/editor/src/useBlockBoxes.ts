/**
 * Shared block-geometry measurement for M7.b (`DragResizeOverlay`) and M7.c's
 * single-block edit overlay (`BlockTextEditor`'s `anchor` mode, issue #129):
 * both need "where on screen is this block right now" without ever reading
 * layout on a hot path (a drag's pointermove, or a keystroke while editing).
 *
 * Measures the slide's viewport rect and each block's current box (an
 * already-positioned block's own `--emiljs-pos-*` inline custom properties,
 * SPEC A13, or its natural in-flow rect converted to canvas percent) once per
 * slide, plus whenever the slide's own layout changes (`ResizeObserver` + a
 * `resize`/`scroll` listener).
 */
import { useLayoutEffect, useReducer, useRef, useState } from 'react';
import type { Slide } from '@emiljs/core';
import { rectToBox, type Box, type Rect } from './geometry.js';

/**
 * A slide's `id` is only unique within its own `<Deck>` — a page with more
 * than one `<Deck>` instance (e.g. this editor's filmstrip previews sitting
 * alongside the live canvas) can render the same `id` more than once, so
 * this must never fall back to `document.getElementById`/`querySelector`.
 */
export function findSlideEl(
  rootEl: HTMLElement | null,
  id: string,
): HTMLElement | null {
  return rootEl?.querySelector<HTMLElement>(`[id="${id}"]`) ?? null;
}

/**
 * Read a positioned block's own `--emiljs-pos-*` inline custom properties
 * (SPEC A13) back off the live DOM node, when it carries all four -- the
 * counterpart to `DragResizeOverlay`'s `applyLiveStyle`, and to the
 * `data-emiljs-positioned` contract the committed render produces. Returns
 * `null` for a block that isn't (yet) absolutely positioned, so the caller
 * falls back to its natural in-flow rect.
 */
export function readPositionStyle(el: HTMLElement): Box | null {
  if (el.getAttribute('data-emiljs-positioned') !== 'true') return null;
  const x = parseFloat(el.style.getPropertyValue('--emiljs-pos-x'));
  const y = parseFloat(el.style.getPropertyValue('--emiljs-pos-y'));
  const w = parseFloat(el.style.getPropertyValue('--emiljs-pos-w'));
  const h = parseFloat(el.style.getPropertyValue('--emiljs-pos-h'));
  if ([x, y, w, h].some(Number.isNaN)) return null;
  // `--emiljs-pos-r` (issue #207) is independently optional even on an
  // otherwise-positioned block -- an un-rotated positioned block carries no
  // rotate attribute at all, so this falls back to 0 rather than failing the
  // whole read the way a missing x/y/w/h does.
  const rRaw = parseFloat(el.style.getPropertyValue('--emiljs-pos-r'));
  return { x, y, w, h, r: Number.isNaN(rRaw) ? 0 : rRaw };
}

export interface BlockBoxes {
  /** The slide's own viewport rect, or `null` until it's found/measured. */
  slideRect: Rect | null;
  /** Each block's current box, in canvas-percent, keyed by anchor. */
  boxes: Record<string, Box>;
  /**
   * Optimistically patch a single box (e.g. right after a drag/resize
   * gesture commits), ahead of the next layout-triggered remeasure.
   */
  setBox: (anchor: string, box: Box) => void;
}

export function useBlockBoxes(
  rootEl: HTMLElement | null,
  slide: Slide,
): BlockBoxes {
  const slideRectRef = useRef<Rect | null>(null);
  const [, forceRerender] = useReducer((c: number) => c + 1, 0);
  const [boxes, setBoxes] = useState<Record<string, Box>>({});

  useLayoutEffect(() => {
    const sectionEl = findSlideEl(rootEl, slide.id);
    if (!sectionEl) {
      slideRectRef.current = null;
      setBoxes({});
      return;
    }

    function measure(): void {
      const r = sectionEl!.getBoundingClientRect();
      slideRectRef.current = {
        left: r.left,
        top: r.top,
        width: r.width,
        height: r.height,
      };
      const next: Record<string, Box> = {};
      for (const block of slide.blocks) {
        const el = sectionEl!.querySelector<HTMLElement>(
          `[data-emiljs-anchor="${block.anchor}"]`,
        );
        if (!el) continue;
        const authored = readPositionStyle(el);
        if (authored) {
          next[block.anchor] = authored;
          continue;
        }
        next[block.anchor] = rectToBox(
          slideRectRef.current!,
          el.getBoundingClientRect(),
        );
      }
      setBoxes(next);
      forceRerender();
    }

    measure();

    const listeners: Array<() => void> = [];
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(sectionEl);
      listeners.push(() => ro.disconnect());
    }
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    listeners.push(() => window.removeEventListener('resize', measure));
    listeners.push(() => window.removeEventListener('scroll', measure, true));
    return () => listeners.forEach((stop) => stop());
  }, [slide, rootEl]);

  function setBox(anchor: string, box: Box): void {
    setBoxes((prev) => ({ ...prev, [anchor]: box }));
  }

  return { slideRect: slideRectRef.current, boxes, setBox };
}
