/**
 * The background framing gesture (issue #331): drag the slide's background
 * image to move it, drag a corner handle to resize it (free by default; hold
 * Shift to lock the aspect ratio, like an image block), the background-image counterpart of `DragResizeOverlay`
 * for blocks. Entered explicitly (a button in `SlidePropertyEditor`'s image
 * panel) rather than always on, since the background sits under every block
 * and a permanent overlay would swallow their clicks; exited via `onDone`
 * (Done button or Escape).
 *
 * Follows `DragResizeOverlay`'s discipline: the slide's rect is measured once
 * at pointerdown and cached, every pointermove is pure arithmetic
 * (`backgroundFrame.ts`) written straight onto the real slide element as the
 * same `--slide-bg-x/-y/-size` custom properties the committed render emits
 * (SPEC A3, so no visible jump), and the frame is committed through
 * `editSlideConfig` only on pointerup.
 *
 * With no authored framing the image is `cover`-centered by the theme, so the
 * starting frame is derived from the image's natural size.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useEmilDeck } from '@emiljs/react';
import {
  coverFrame,
  formatFrame,
  moveFrame,
  parseFrame,
  resizeFrame,
  type Frame,
  type FrameHandle,
} from './backgroundFrame.js';
import type { Rect } from './geometry.js';
import { findSlideEl } from './useBlockBoxes.js';

export interface BackgroundOverlayProps {
  /** Called when the user finishes (Done button or Escape). */
  onDone: () => void;
  /** Slide index to overlay; defaults to the deck's current nav index. */
  index?: number;
}

interface DragState {
  mode: 'move' | FrameHandle;
  rect: Rect;
  start: Frame;
  startClientX: number;
  startClientY: number;
  pointerId: number;
}

const HANDLES: FrameHandle[] = ['nw', 'ne', 'sw', 'se'];

const HANDLE_CURSORS: Record<FrameHandle, string> = {
  nw: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  se: 'nwse-resize',
};

function applyLiveFrame(el: HTMLElement, frame: Frame): void {
  const { position, size } = formatFrame(frame);
  const [x, y] = position.split(' ').map((s) => s.replace('%', ''));
  el.style.setProperty('--slide-bg-x', x!);
  el.style.setProperty('--slide-bg-y', y!);
  el.style.setProperty('--slide-bg-size', size);
}

/** Undo `applyLiveFrame`; React's re-render of the committed config re-emits whatever the model says. */
function clearLiveFrame(el: HTMLElement): void {
  el.style.removeProperty('--slide-bg-x');
  el.style.removeProperty('--slide-bg-y');
  el.style.removeProperty('--slide-bg-size');
}

function urlOf(backgroundImage: string): string | null {
  const m = /url\(\s*(["']?)(.*?)\1\s*\)/.exec(backgroundImage);
  return m ? m[2]! : null;
}

export function BackgroundOverlay({
  onDone,
  index,
}: BackgroundOverlayProps): React.JSX.Element | null {
  const { deck, rootEl, index: navIndex, editSlideConfig } = useEmilDeck();
  const activeIndex = index ?? navIndex;
  const slide = deck.slides[activeIndex];

  const [rect, setRect] = useState<Rect | null>(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  const slideElRef = useRef<HTMLElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const frameRef = useRef<Frame | null>(null);
  frameRef.current = frame;

  const authored = parseFrame(
    slide?.config.backgroundPosition,
    slide?.config.backgroundSize,
  );
  const authoredRef = useRef<Frame | null>(null);
  authoredRef.current = authored;

  // Measure the slide on mount and on layout change.
  useLayoutEffect(() => {
    if (!slide) return;
    const el = findSlideEl(rootEl, slide.id);
    slideElRef.current = el;
    if (!el) return;
    function measure(): void {
      const r = el!.getBoundingClientRect();
      setRect({ left: r.left, top: r.top, width: r.width, height: r.height });
    }
    measure();
    const stops: Array<() => void> = [];
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      stops.push(() => ro.disconnect());
    }
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    stops.push(() => window.removeEventListener('resize', measure));
    stops.push(() => window.removeEventListener('scroll', measure, true));
    return () => {
      stops.forEach((stop) => stop());
      // Hand the slide back to what the model says. React already applied the
      // committed values to this element and won't re-apply an unchanged
      // style, so merely clearing the live preview would drop the framing.
      const committed = authoredRef.current;
      if (committed) applyLiveFrame(el, committed);
      else clearLiveFrame(el);
    };
  }, [slide?.id, rootEl]);

  // Seed the starting frame: authored framing, else the theme's `cover`.
  useEffect(() => {
    if (!slide || !rect || frameRef.current) return;
    if (authored) {
      setFrame(authored);
      return;
    }
    const el = slideElRef.current;
    const src = el ? urlOf(getComputedStyle(el).backgroundImage) : null;
    if (!src) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled || img.naturalWidth === 0) return;
      setFrame(
        coverFrame(
          { width: img.naturalWidth, height: img.naturalHeight },
          rect,
        ),
      );
    };
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [slide?.id, rect != null, frame == null]);

  // Keep the live preview in step with the in-progress frame.
  useLayoutEffect(() => {
    const el = slideElRef.current;
    if (el && frame) applyLiveFrame(el, frame);
  }, [frame]);

  useEffect(() => {
    function onKey(e: KeyboardEvent): void {
      if (e.key === 'Escape') onDone();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDone]);

  function commit(next: Frame): void {
    const { position, size } = formatFrame(next);
    editSlideConfig(activeIndex, {
      'background-position': position,
      'background-size': size,
    });
  }

  function beginDrag(
    e: React.PointerEvent<HTMLDivElement>,
    mode: DragState['mode'],
  ): void {
    if (!rect || !frame) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      mode,
      rect,
      start: frame,
      startClientX: e.clientX,
      startClientY: e.clientY,
      pointerId: e.pointerId,
    };
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    setFrame(
      drag.mode === 'move'
        ? moveFrame(drag.rect, drag.start, dx, dy)
        : resizeFrame(drag.rect, drag.start, drag.mode, dx, dy, e.shiftKey),
    );
  }

  function endDrag(e: React.PointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    dragRef.current = null;
    const next = frameRef.current;
    // A stationary click is not a gesture: don't write framing for it.
    if (next && next !== drag.start) commit(next);
  }

  function reset(): void {
    const el = slideElRef.current;
    if (el) clearLiveFrame(el);
    setFrame(null);
    editSlideConfig(activeIndex, {
      'background-position': undefined,
      'background-size': undefined,
    });
  }

  if (!rect || !frame) return null;

  const box = {
    left: rect.left + (frame.x / 100) * rect.width,
    top: rect.top + (frame.y / 100) * rect.height,
    width: (frame.w / 100) * rect.width,
    height: (frame.h / 100) * rect.height,
  };

  return (
    <div role="group" aria-label="Background framing">
      <div
        role="button"
        aria-label="Move background"
        onPointerDown={(e) => beginDrag(e, 'move')}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        style={{
          position: 'fixed',
          ...box,
          outline: '1px dashed #3b82f6',
          cursor: 'move',
          touchAction: 'none',
        }}
      >
        {HANDLES.map((h) => (
          <div
            key={h}
            role="button"
            aria-label={`Background handle ${h}`}
            onPointerDown={(e) => beginDrag(e, h)}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            style={{
              position: 'absolute',
              width: 10,
              height: 10,
              marginLeft: -5,
              marginTop: -5,
              background: '#3b82f6',
              touchAction: 'none',
              cursor: HANDLE_CURSORS[h],
              left: h === 'nw' || h === 'sw' ? 0 : '100%',
              top: h === 'nw' || h === 'ne' ? 0 : '100%',
            }}
          />
        ))}
      </div>
      <div
        style={{
          position: 'fixed',
          left: rect.left + rect.width - 8,
          top: rect.top + rect.height + 8,
          transform: 'translateX(-100%)',
          display: 'flex',
          gap: '0.25rem',
        }}
      >
        <button type="button" onClick={reset}>
          Reset framing
        </button>
        <button type="button" onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  );
}
