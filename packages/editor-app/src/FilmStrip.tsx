/**
 * The left-sidebar slide navigator (issue #121): one scaled-down preview per
 * slide, click-to-jump via `useEmilDeck().go`, with the current slide
 * highlighted. Renders as `children` of `<Deck>` (react.md §2) so it can read
 * `deck`/`index` and drive navigation, but portals its DOM into the sidebar
 * slot `App.tsx` reserves outside `.emiljs`, the same way `EditorCanvas`
 * portals Prev/Next into `MenuBar`'s slot.
 *
 * Each thumbnail renders the real `<Slide>` (not a screenshot — there is no
 * render-to-image utility in the repo) inside its own `.filmstrip-thumb-ref`
 * > `.emiljs` wrapper (deliberately *not* `deck-embed.css`'s `.deck-embed`:
 * that rule shrinks the slide to 75% of its box and centers the remainder,
 * a look meant to give the live editing canvas visible breathing room —
 * exactly wrong for a filmstrip tile, which should fill edge to edge).
 * `filmstrip.css` gives thumbnails their own exact-fit rule instead.
 *
 * That wrapper is deliberately held at a *fixed* `REF_WIDTH`, not the
 * thumbnail's real (much smaller) box: the theme's `font-size` is
 * `cqw`-relative to the nearest `container-type: size` ancestor
 * (`.filmstrip-thumb-ref`), and the exact-fit `zoom` is *also* `cqw` off
 * that same ancestor. Both scale linearly with that ancestor's width, so
 * letting the thumbnail's true tiny width drive both at once compounds them
 * quadratically — text ends up far smaller than the box shrink alone would
 * suggest (confirmed by measuring rendered glyph size at several widths).
 * Rendering at a fixed `REF_WIDTH` keeps that pair proportioned exactly as
 * the live pane is, and a single separate linear `transform: scale` (in
 * `filmstrip.css`, keyed off the thumbnail's *own* `cqw`) shrinks the
 * already-correct rendering down to the actual thumbnail box — `transform`
 * is a paint-time-only operation, so it can't re-enter that compounding.
 *
 * Drag-to-reorder (issue #125) hand-rolls pointer-event dragging rather than
 * pulling in a dnd library, mirroring `@emiljs/editor`'s `DragResizeOverlay`/
 * `geometry.ts`: every thumbnail's rect is measured once at `pointerdown` and
 * cached, so `pointermove` is pure arithmetic against that cache (no
 * per-move `getBoundingClientRect` reflow). A small movement threshold tells
 * a click from a drag, the same disambiguation `DragResizeOverlay` uses (its
 * `CLICK_THRESHOLD_PX`/#129) — below it the gesture still navigates via
 * `go(i)`; at or past it, it commits a reorder via `useEmilDeck().moveSlide`,
 * which writes back through the parser (structure -> source, DESIGN 5.8)
 * rather than reordering only the in-memory/DOM list.
 */
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Deck as DeckModel } from '@emiljs/core';
import { containerStyleEntries } from '@emiljs/core';
import { Slide, useEmilDeck } from '@emiljs/react';
import './filmstrip.css';

const REF_WIDTH = 640;

/** Below this many px of vertical movement, a gesture is a click, not a drag (mirrors DragResizeOverlay's CLICK_THRESHOLD_PX). */
const CLICK_THRESHOLD_PX = 3;

function containerStyle(deck: DeckModel): React.CSSProperties | undefined {
  const entries = containerStyleEntries(deck);
  return entries.length
    ? (Object.fromEntries(entries) as React.CSSProperties)
    : undefined;
}

interface ThumbRect {
  top: number;
  height: number;
}

interface DragState {
  from: number;
  rects: ThumbRect[];
  startClientY: number;
  pointerId: number;
}

/** The index (0..rects.length) of the original slot `y` falls before — i.e. "insert before this slot." */
function slotAtY(rects: ThumbRect[], y: number): number {
  for (let i = 0; i < rects.length; i++) {
    if (y < rects[i]!.top + rects[i]!.height / 2) return i;
  }
  return rects.length;
}

/** Convert a "insert before original slot `raw`" index to a `moveSlide`-compatible `to` index, accounting for `from`'s removal shifting later slots left by one. */
function toIndex(from: number, raw: number, length: number): number {
  const to = raw > from ? raw - 1 : raw;
  return Math.min(Math.max(to, 0), length - 1);
}

export function FilmStrip({
  sidebarEl,
}: {
  sidebarEl: HTMLDivElement | null;
}): React.JSX.Element | null {
  const { deck, index, go, moveSlide } = useEmilDeck();
  const listRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const suppressClickRef = useRef(false);
  const [drag, setDrag] = useState<{
    from: number;
    dy: number;
    rawTarget: number;
  } | null>(null);

  if (!sidebarEl) return null;

  const aspect = deck.frontmatter.aspect ?? 1.7778;

  function beginDrag(
    e: React.PointerEvent<HTMLButtonElement>,
    i: number,
  ): void {
    const list = listRef.current;
    if (!list) return;
    const rects = Array.from(
      list.querySelectorAll<HTMLElement>('.filmstrip-thumb'),
    ).map((el): ThumbRect => {
      const r = el.getBoundingClientRect();
      return { top: r.top, height: r.height };
    });
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      from: i,
      rects,
      startClientY: e.clientY,
      pointerId: e.pointerId,
    };
  }

  function onPointerMove(e: React.PointerEvent<HTMLButtonElement>): void {
    const state = dragRef.current;
    if (!state || e.pointerId !== state.pointerId) return;
    const dy = e.clientY - state.startClientY;
    if (Math.abs(dy) < CLICK_THRESHOLD_PX && drag === null) return;
    const rawTarget = slotAtY(state.rects, e.clientY);
    setDrag({ from: state.from, dy, rawTarget });
  }

  function endDrag(e: React.PointerEvent<HTMLButtonElement>): void {
    const state = dragRef.current;
    if (!state || e.pointerId !== state.pointerId) return;
    dragRef.current = null;
    setDrag(null);

    const dy = e.clientY - state.startClientY;
    if (Math.abs(dy) < CLICK_THRESHOLD_PX) return; // A click: onClick handles navigation.

    suppressClickRef.current = true;
    const rawTarget = slotAtY(state.rects, e.clientY);
    const to = toIndex(state.from, rawTarget, state.rects.length);
    if (to !== state.from) moveSlide(state.from, to);
  }

  return createPortal(
    <div
      ref={listRef}
      role="list"
      aria-label="Slides"
      style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}
    >
      {deck.slides.map((slide, i) => {
        const active = i === index;
        const dragging = drag?.from === i;
        const dropBefore = drag != null && drag.rawTarget === i;
        const dropAfter =
          drag != null &&
          drag.rawTarget === deck.slides.length &&
          i === deck.slides.length - 1;
        return (
          <button
            key={slide.uid ?? slide.id}
            type="button"
            role="listitem"
            aria-label={`Slide ${i + 1}`}
            aria-current={active ? 'true' : undefined}
            aria-grabbed={dragging ? 'true' : undefined}
            onPointerDown={(e) => beginDrag(e, i)}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onClick={() => {
              if (suppressClickRef.current) {
                suppressClickRef.current = false;
                return;
              }
              go(i);
            }}
            className="filmstrip-thumb"
            style={{
              aspectRatio: String(aspect),
              border: active ? '2px solid #3b82f6' : '1px solid #ddd',
              borderTop: dropBefore ? '3px solid #f59e0b' : undefined,
              borderBottom: dropAfter ? '3px solid #f59e0b' : undefined,
              transform: dragging ? `translateY(${drag.dy}px)` : undefined,
              position: dragging ? 'relative' : undefined,
              zIndex: dragging ? 1 : undefined,
              touchAction: 'none',
            }}
          >
            <div
              className="filmstrip-thumb-scaler"
              style={{ width: REF_WIDTH, height: REF_WIDTH / aspect }}
            >
              <div className="filmstrip-thumb-ref">
                <div
                  className="emiljs"
                  data-mode="scroll"
                  style={containerStyle(deck)}
                >
                  <Slide slide={slide} index={i} total={deck.slides.length} />
                </div>
              </div>
            </div>
          </button>
        );
      })}
    </div>,
    sidebarEl,
  );
}
