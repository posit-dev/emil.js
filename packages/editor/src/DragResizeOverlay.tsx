/**
 * M7.b — drag/resize (editor.md §3, ROADMAP Stage 7), the stage gate itself:
 * dragging or resizing a block writes back canvas-unit position/size via
 * `positions:` (contract SPEC A13, Prereq B) and re-renders identically at
 * every viewport size, because percentages are relative to the slide's fixed
 * `--emiljs-basis` canvas (DESIGN 5.2), not the viewport.
 *
 * Renders as `children` of `<Deck>` (react.md §2): inside the deck context,
 * outside the `.emiljs` contract container. Each block gets a `position:
 * fixed` handle box, kept aligned with the live slide element by measuring
 * its viewport rect only on mount/slide-change/layout-change (`ResizeObserver`
 * + a `resize`/`scroll` listener) -- never on every pointermove, which would
 * force a synchronous reflow per frame. During a drag/resize gesture the
 * slide's rect is measured exactly once, at pointerdown, and cached; every
 * subsequent pointermove computes the next box via pure arithmetic
 * (`geometry.ts`) against that cached rect. The box is committed -- merged
 * into the slide's `positions:` map via `editSlideConfig` -- only on
 * pointerup, matching `SlidePropertyEditor`/`BlockTextEditor`'s
 * commit-on-finish discipline (no write-back spam mid-gesture).
 *
 * Selection is opt-in and controlled by the caller (`selected`/`onSelect`):
 * when omitted, every block shows its handles at once (the original,
 * always-on behavior); when `selected` is passed (even `null`), only the
 * selected block gets resize handles, other blocks become click targets that
 * report their anchor via `onSelect` instead of starting a drag, and
 * double-clicking the selected block reports `onEditRequest` so a caller can
 * swap in `BlockTextEditor`'s single-block mode.
 */
import { useLayoutEffect, useReducer, useRef, useState } from 'react';
import { useEmilDeck } from '@emiljs/react';
import type { ElementPosition } from '@emiljs/core';
import {
  boxToRect,
  dragBox,
  rectToBox,
  resizeBox,
  type Box,
  type Rect,
  type ResizeHandle,
} from './geometry.js';

export interface DragResizeOverlayProps {
  /** Slide index to overlay; defaults to the deck's current nav index. */
  index?: number;
  /** Controlled selected block anchor; omit to show every block's handles at once. */
  selected?: string | null;
  /** Called when a block is clicked while selection is controlled. */
  onSelect?: (anchor: string | null) => void;
  /** Called when the selected block is double-clicked. */
  onEditRequest?: (anchor: string) => void;
}

interface DragState {
  anchor: string;
  mode: 'move' | 'resize';
  handle?: ResizeHandle;
  rect: Rect;
  start: Box;
  startClientX: number;
  startClientY: number;
  pointerId: number;
}

const HANDLE_OFFSETS: Record<ResizeHandle, React.CSSProperties> = {
  nw: { top: -5, left: -5 },
  ne: { top: -5, right: -5 },
  sw: { bottom: -5, left: -5 },
  se: { bottom: -5, right: -5 },
};

const HANDLES: ResizeHandle[] = ['nw', 'ne', 'sw', 'se'];

export function DragResizeOverlay({
  index,
  selected,
  onSelect,
  onEditRequest,
}: DragResizeOverlayProps): React.JSX.Element | null {
  const selectionControlled = selected !== undefined;
  const { deck, index: navIndex, editSlideConfig } = useEmilDeck();
  const activeIndex = index ?? navIndex;
  const slide = deck.slides[activeIndex];

  if (!slide) {
    throw new Error(`DragResizeOverlay: no slide at index ${activeIndex}`);
  }
  const activeSlide = slide;

  const slideRectRef = useRef<Rect | null>(null);
  const [, forceRerender] = useReducer((c: number) => c + 1, 0);
  const [boxes, setBoxes] = useState<Record<string, Box>>({});
  const [live, setLive] = useState<{ anchor: string; box: Box } | null>(null);
  const dragRef = useRef<DragState | null>(null);

  // Measure the slide's viewport rect and each block's current box (authored
  // `positions:`, or its natural in-flow rect converted to canvas percent)
  // once per slide, plus whenever the slide's own layout changes -- never on
  // every pointermove.
  useLayoutEffect(() => {
    const sectionEl = document.getElementById(activeSlide.id);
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
      for (const block of activeSlide.blocks) {
        const authored = activeSlide.config.positions?.[block.anchor];
        if (
          authored?.x != null &&
          authored.y != null &&
          authored.w != null &&
          authored.h != null
        ) {
          next[block.anchor] = {
            x: authored.x,
            y: authored.y,
            w: authored.w,
            h: authored.h,
          };
          continue;
        }
        const el = sectionEl!.querySelector(
          `[data-emiljs-anchor="${block.anchor}"]`,
        );
        if (!el) continue;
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
  }, [activeSlide]);

  function beginDrag(
    e: React.PointerEvent<HTMLDivElement>,
    anchor: string,
    mode: 'move' | 'resize',
    handle?: ResizeHandle,
  ): void {
    const sectionEl = document.getElementById(activeSlide.id);
    const start = boxes[anchor];
    if (!sectionEl || !start) return;
    const r = sectionEl.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      anchor,
      mode,
      handle,
      rect: { left: r.left, top: r.top, width: r.width, height: r.height },
      start,
      startClientX: e.clientX,
      startClientY: e.clientY,
      pointerId: e.pointerId,
    };
    setLive({ anchor, box: start });
  }

  function currentBox(drag: DragState, clientX: number, clientY: number): Box {
    const dx = clientX - drag.startClientX;
    const dy = clientY - drag.startClientY;
    return drag.mode === 'move'
      ? dragBox(drag.rect, drag.start, dx, dy)
      : resizeBox(drag.rect, drag.start, drag.handle!, dx, dy);
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    setLive({
      anchor: drag.anchor,
      box: currentBox(drag, e.clientX, e.clientY),
    });
  }

  function endDrag(e: React.PointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    const box = currentBox(drag, e.clientX, e.clientY);
    dragRef.current = null;
    setLive(null);
    setBoxes((prev) => ({ ...prev, [drag.anchor]: box }));

    const position: ElementPosition = {
      x: box.x,
      y: box.y,
      w: box.w,
      h: box.h,
    };
    const positions = {
      ...activeSlide.config.positions,
      [drag.anchor]: position,
    };
    editSlideConfig(activeIndex, { positions });
  }

  const slideRect = slideRectRef.current;
  if (!slideRect) return null;

  return (
    <>
      {activeSlide.blocks.map((block) => {
        const box =
          live?.anchor === block.anchor ? live.box : boxes[block.anchor];
        if (!box) return null;
        const px = boxToRect(slideRect, box);
        const isSelected = !selectionControlled || selected === block.anchor;
        return (
          <div
            key={`${activeSlide.id}-${block.anchor}`}
            role="group"
            aria-label={`Position ${block.anchor}`}
            onPointerDown={(e) => {
              if (selectionControlled && !isSelected) {
                onSelect?.(block.anchor);
                return;
              }
              beginDrag(e, block.anchor, 'move');
            }}
            onDoubleClick={() => {
              if (isSelected) onEditRequest?.(block.anchor);
            }}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            style={{
              position: 'fixed',
              left: px.left,
              top: px.top,
              width: px.width,
              height: px.height,
              boxSizing: 'border-box',
              border: isSelected
                ? '1px dashed #3b82f6'
                : '1px dashed transparent',
              cursor: isSelected ? 'move' : 'pointer',
              touchAction: 'none',
            }}
          >
            {isSelected &&
              HANDLES.map((handle) => (
                <div
                  key={handle}
                  role="button"
                  aria-label={`Resize ${block.anchor} ${handle}`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    beginDrag(e, block.anchor, 'resize', handle);
                  }}
                  onPointerMove={onPointerMove}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  style={{
                    position: 'absolute',
                    width: 10,
                    height: 10,
                    background: '#3b82f6',
                    touchAction: 'none',
                    cursor: `${handle}-resize`,
                    ...HANDLE_OFFSETS[handle],
                  }}
                />
              ))}
          </div>
        );
      })}
    </>
  );
}
