/**
 * Zoom/pan surface for the editor canvas (issue #131). Wraps the letterboxed
 * deck in a transformed layer (see `viewport.ts`) and owns the gestures:
 * ctrl/cmd+wheel and trackpad pinch (browsers report pinch as ctrl+wheel)
 * zoom about the cursor, a plain wheel / two-finger trackpad scroll pans, and
 * space+drag or middle-button drag pans. `ViewportControls` is the menu-bar
 * slider, +/- buttons and reset button, portaled into the bar like the other
 * canvas controls.
 *
 * Zoom resizes the layer (and the slide re-fits inside it) rather than
 * scaling it, so text is re-rasterized crisp; pan is a translate. The block
 * overlays only re-measure on `resize`/`scroll`/slide `ResizeObserver`, which
 * a pure translate does not trigger, so every viewport change dispatches a
 * synthetic window `resize` to make them re-measure.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { isEditableTarget } from '@emiljs/runtime';
import {
  DEFAULT_VIEWPORT,
  MAX_ZOOM,
  MIN_ZOOM,
  isDefaultViewport,
  panBy,
  viewportLayerSize,
  viewportTransform,
  wheelZoomFactor,
  zoomAt,
  type Viewport,
} from './viewport.js';

/**
 * A client point relative to the container's content box, which is where the
 * zoomed layer's top-left (the zoom/pan origin) sits when unpanned.
 */
function contentPoint(
  el: HTMLElement,
  clientX: number,
  clientY: number,
): { x: number; y: number } {
  const rect = el.getBoundingClientRect();
  const style = getComputedStyle(el);
  return {
    x: clientX - rect.left - (parseFloat(style.paddingLeft) || 0),
    y: clientY - rect.top - (parseFloat(style.paddingTop) || 0),
  };
}

export function CanvasViewport({
  view,
  onChange,
  style,
  children,
}: {
  view: Viewport;
  onChange: (next: Viewport) => void;
  /** Layout styles for the clipping container (padding, flex, ...). */
  style?: React.CSSProperties;
  children: React.ReactNode;
}): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [panning, setPanning] = useState(false);
  const panDragRef = useRef<{ x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    window.dispatchEvent(new Event('resize'));
  }, [view]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    function onWheel(e: WheelEvent): void {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const current = viewRef.current;
        onChangeRef.current(
          zoomAt(
            current,
            current.zoom * wheelZoomFactor(e.deltaY),
            contentPoint(el!, e.clientX, e.clientY),
          ),
        );
        return;
      }
      onChangeRef.current(panBy(viewRef.current, -e.deltaX, -e.deltaY));
    }
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent): void {
      if (e.code === 'Space' && !isEditableTarget(e.target)) {
        e.preventDefault();
        setSpaceHeld(true);
      }
    }
    function onKeyUp(e: KeyboardEvent): void {
      if (e.code === 'Space') setSpaceHeld(false);
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  function beginPan(e: React.PointerEvent<HTMLDivElement>): void {
    if (!(spaceHeld && e.button === 0) && e.button !== 1) return;
    e.preventDefault();
    // Keep the editor's "click outside deselects" handler (a window
    // pointerdown listener) from treating a pan as a click on the background.
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    panDragRef.current = { x: e.clientX, y: e.clientY };
    setPanning(true);
  }

  function movePan(e: React.PointerEvent<HTMLDivElement>): void {
    const last = panDragRef.current;
    if (!last) return;
    panDragRef.current = { x: e.clientX, y: e.clientY };
    onChange(panBy(view, e.clientX - last.x, e.clientY - last.y));
  }

  function endPan(): void {
    panDragRef.current = null;
    setPanning(false);
  }

  return (
    <div
      ref={containerRef}
      data-testid="canvas-viewport"
      onPointerDownCapture={beginPan}
      onPointerMove={movePan}
      onPointerUp={endPan}
      onPointerCancel={endPan}
      style={{
        position: 'relative',
        ...style,
        overflow: 'hidden',
        cursor: panning ? 'grabbing' : spaceHeld ? 'grab' : undefined,
      }}
    >
      <div
        data-testid="canvas-viewport-layer"
        style={{
          width: viewportLayerSize(view),
          height: viewportLayerSize(view),
          transform: viewportTransform(view),
        }}
      >
        {children}
      </div>
      {!isDefaultViewport(view) && (
        <button
          type="button"
          onClick={() => onChange(DEFAULT_VIEWPORT)}
          style={{ position: 'absolute', right: '1rem', bottom: '1rem' }}
        >
          Reset view
        </button>
      )}
    </div>
  );
}

const ZOOM_STEP = 1.25;

export function ViewportControls({
  navBarEl,
  view,
  onChange,
}: {
  navBarEl: HTMLDivElement | null;
  view: Viewport;
  onChange: (next: Viewport) => void;
}): React.JSX.Element | null {
  if (!navBarEl) return null;
  // Button/slider zoom pivots on the middle of the visible canvas.
  const setZoom = (zoom: number): void => {
    const el = document.querySelector<HTMLElement>(
      '[data-testid="canvas-viewport"]',
    );
    if (!el) return;
    const rect = el.getBoundingClientRect();
    onChange(
      zoomAt(
        view,
        zoom,
        contentPoint(
          el,
          rect.left + rect.width / 2,
          rect.top + rect.height / 2,
        ),
      ),
    );
  };
  return createPortal(
    <div
      role="group"
      aria-label="Zoom"
      style={{ display: 'flex', gap: '0.25rem', alignItems: 'center' }}
    >
      <button
        type="button"
        aria-label="Zoom out"
        onClick={() => setZoom(view.zoom / ZOOM_STEP)}
        disabled={view.zoom <= MIN_ZOOM}
      >
        -
      </button>
      <input
        type="range"
        aria-label="Zoom level"
        min={Math.round(MIN_ZOOM * 100)}
        max={Math.round(MAX_ZOOM * 100)}
        step={5}
        value={Math.round(view.zoom * 100)}
        onChange={(e) => setZoom(Number(e.target.value) / 100)}
      />
      <button
        type="button"
        aria-label="Zoom in"
        onClick={() => setZoom(view.zoom * ZOOM_STEP)}
        disabled={view.zoom >= MAX_ZOOM}
      >
        +
      </button>
      <span style={{ minWidth: '3ch', fontSize: '0.85rem' }}>
        {Math.round(view.zoom * 100)}%
      </span>
    </div>,
    navBarEl,
  );
}
