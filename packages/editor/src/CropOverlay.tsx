/**
 * The crop gesture (issue #209): a distinct on-canvas mode from
 * `DragResizeOverlay`'s drag/resize/rotate handles, since cropping is image
 * content, not the block's own position/size box (SPEC A13's rationale: crop
 * is image-only and inherently spatial, unlike opacity/flip's toolbar-only
 * controls). Entered explicitly (e.g. a "Crop" button in `ImageToolbar`,
 * `@emiljs/editor-app`) rather than always showing alongside the resize
 * handles, and exited via `onDone`, called on both confirm and cancel so the
 * caller (which owns the "is this block in crop mode" boolean, mirroring
 * `editing`/`BlockTextEditor`) can swap back to the normal overlay.
 *
 * Measures the block's own rendered `<img>` -- not the block's wrapper box
 * `useBlockBoxes` measures -- once on mount and on layout change, the same
 * once-per-gesture-then-cache discipline `DragResizeOverlay` follows for its
 * own rect. Each of 8 handles (4 corners, 4 edges) adjusts one or two of the
 * crop rectangle's `left`/`top`/`right`/`bottom` insets (`resizeCropBox`,
 * `geometry.ts`); a live preview is applied directly to the real `<img>`
 * element on every pointermove (mirroring `DragResizeOverlay.applyLiveStyle`)
 * via the same `--emiljs-pos-crop-*`/`transform` values the committed render
 * resolves to (`render.ts`'s `cropTransform`), so there is no visible jump at
 * confirm. Only committed (via `setCropAttr`, written through `editSlide`) on
 * explicit confirm -- Enter, or the Confirm button -- never per pointermove;
 * Escape or the Cancel button discards the pending crop and restores the
 * image's previous (committed) appearance.
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { useEmilDeck } from '@emiljs/react';
import { readCropAttr, setCropAttr } from './blocks.js';
import { findSlideEl } from './useBlockBoxes.js';
import {
  cropTransform,
  resizeCropBox,
  type CropBox,
  type CropHandle,
  type Rect,
} from './geometry.js';

export interface CropOverlayProps {
  /** The image block's anchor, already in crop mode by the time this mounts. */
  anchor: string;
  /** Called once the gesture ends, whether confirmed or cancelled. */
  onDone: () => void;
  /** Slide index to overlay; defaults to the deck's current nav index. */
  index?: number;
}

interface DragState {
  handle: CropHandle;
  rect: Rect;
  start: CropBox;
  startClientX: number;
  startClientY: number;
  pointerId: number;
}

const HANDLES: CropHandle[] = ['nw', 'n', 'ne', 'w', 'e', 'sw', 's', 'se'];

const HANDLE_CURSORS: Record<CropHandle, string> = {
  nw: 'nwse-resize',
  n: 'ns-resize',
  ne: 'nesw-resize',
  w: 'ew-resize',
  e: 'ew-resize',
  sw: 'nesw-resize',
  s: 'ns-resize',
  se: 'nwse-resize',
};

function applyLiveCropStyle(el: HTMLElement, crop: CropBox): void {
  const { sx, sy, ox, oy } = cropTransform(crop);
  el.style.setProperty('transform-origin', `${ox}% ${oy}%`);
  el.style.setProperty('transform', `scale(${sx}, ${sy})`);
}

/** Undo `applyLiveCropStyle`, restoring whatever the committed CSS (`vocabulary.css`) resolves to. */
function clearLiveCropStyle(el: HTMLElement): void {
  el.style.removeProperty('transform-origin');
  el.style.removeProperty('transform');
}

export function CropOverlay({
  anchor,
  onDone,
  index,
}: CropOverlayProps): React.JSX.Element | null {
  const { deck, rootEl, index: navIndex, editSlide } = useEmilDeck();
  const activeIndex = index ?? navIndex;
  const slide = deck.slides[activeIndex];
  const block = slide?.blocks.find((b) => b.anchor === anchor);

  const [imgRect, setImgRect] = useState<Rect | null>(null);
  const [crop, setCrop] = useState<CropBox>({ l: 0, t: 0, r: 0, b: 0 });
  const imgElRef = useRef<HTMLElement | null>(null);
  const dragRef = useRef<DragState | null>(null);

  useLayoutEffect(() => {
    if (!slide || !block) return;
    const sectionEl = findSlideEl(rootEl, slide.id);
    const wrapperEl = sectionEl?.querySelector<HTMLElement>(
      `[data-emiljs-anchor="${anchor}"]`,
    );
    const imgEl = wrapperEl?.querySelector<HTMLElement>('img') ?? null;
    imgElRef.current = imgEl;
    if (!imgEl) {
      setImgRect(null);
      return;
    }
    setCrop(readCropAttr(slide.source, block) ?? { l: 0, t: 0, r: 0, b: 0 });

    function measure(): void {
      const r = imgEl!.getBoundingClientRect();
      setImgRect({
        left: r.left,
        top: r.top,
        width: r.width,
        height: r.height,
      });
    }
    measure();

    const listeners: Array<() => void> = [];
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(imgEl);
      listeners.push(() => ro.disconnect());
    }
    window.addEventListener('resize', measure);
    listeners.push(() => window.removeEventListener('resize', measure));
    return () => listeners.forEach((stop) => stop());
    // `block`/`slide` are looked up fresh each render from `deck`/`anchor`;
    // only `anchor`/`rootEl` identify a distinct gesture target.
  }, [anchor, rootEl]);

  useLayoutEffect(() => {
    const el = imgElRef.current;
    if (el) applyLiveCropStyle(el, crop);
  }, [crop]);

  function cancel(): void {
    const el = imgElRef.current;
    if (el) clearLiveCropStyle(el);
    onDone();
  }

  function confirm(): void {
    const el = imgElRef.current;
    if (el) clearLiveCropStyle(el);
    if (slide && block) {
      const next = setCropAttr(slide.source, block, crop);
      if (next !== slide.source) editSlide(activeIndex, next);
    }
    onDone();
  }

  useLayoutEffect(() => {
    function onKey(e: KeyboardEvent): void {
      if (e.key === 'Escape') cancel();
      if (e.key === 'Enter') confirm();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [crop]);

  function beginDrag(
    e: React.PointerEvent<HTMLDivElement>,
    handle: CropHandle,
  ): void {
    if (!imgRect) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      handle,
      rect: imgRect,
      start: crop,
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
    setCrop(resizeCropBox(drag.rect, drag.start, drag.handle, dx, dy));
  }

  function endDrag(e: React.PointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    dragRef.current = null;
  }

  if (!imgRect) return null;

  const rectStyle = (h: CropHandle): React.CSSProperties => {
    const positions: Record<
      CropHandle,
      { top?: string; left?: string; bottom?: string; right?: string }
    > = {
      nw: { top: `${crop.t}%`, left: `${crop.l}%` },
      n: { top: `${crop.t}%`, left: `50%` },
      ne: { top: `${crop.t}%`, right: `${crop.r}%` },
      w: { top: '50%', left: `${crop.l}%` },
      e: { top: '50%', right: `${crop.r}%` },
      sw: { bottom: `${crop.b}%`, left: `${crop.l}%` },
      s: { bottom: `${crop.b}%`, left: `50%` },
      se: { bottom: `${crop.b}%`, right: `${crop.r}%` },
    };
    return {
      position: 'absolute',
      width: 10,
      height: 10,
      marginLeft: -5,
      marginTop: -5,
      background: '#3b82f6',
      touchAction: 'none',
      cursor: HANDLE_CURSORS[h],
      ...positions[h],
    };
  };

  return (
    <div
      role="group"
      aria-label={`Crop ${anchor}`}
      style={{
        position: 'fixed',
        left: imgRect.left,
        top: imgRect.top,
        width: imgRect.width,
        height: imgRect.height,
      }}
    >
      {/* Dimmed mask over the insets being cropped away, so the kept region reads clearly: one strip per edge, rather than a single `box-shadow` (whose offsets can't be percentages). */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: `${crop.t}%`,
          background: 'rgba(0,0,0,0.5)',
          pointerEvents: 'none',
        }}
      />
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          height: `${crop.b}%`,
          background: 'rgba(0,0,0,0.5)',
          pointerEvents: 'none',
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: `${crop.t}%`,
          bottom: `${crop.b}%`,
          left: 0,
          width: `${crop.l}%`,
          background: 'rgba(0,0,0,0.5)',
          pointerEvents: 'none',
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: `${crop.t}%`,
          bottom: `${crop.b}%`,
          right: 0,
          width: `${crop.r}%`,
          background: 'rgba(0,0,0,0.5)',
          pointerEvents: 'none',
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: `${crop.t}%`,
          left: `${crop.l}%`,
          right: `${crop.r}%`,
          bottom: `${crop.b}%`,
          outline: '1px dashed #3b82f6',
          pointerEvents: 'none',
        }}
      />
      {HANDLES.map((h) => (
        <div
          key={h}
          role="button"
          aria-label={`Crop handle ${h}`}
          onPointerDown={(e) => beginDrag(e, h)}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          style={rectStyle(h)}
        />
      ))}
      <div
        style={{
          position: 'absolute',
          bottom: -36,
          right: 0,
          display: 'flex',
          gap: '0.25rem',
        }}
      >
        <button type="button" onClick={confirm}>
          Confirm crop
        </button>
        <button type="button" onClick={cancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
