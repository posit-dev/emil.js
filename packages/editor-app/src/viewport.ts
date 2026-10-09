/**
 * Canvas viewport (issue #131): zoom and pan as a pure CSS transform on the
 * canvas wrapper. Layout never depends on viewport size (DESIGN 5.2), so the
 * transform is all that changes; `DragResizeOverlay` and friends measure with
 * `getBoundingClientRect`, which already reports the transformed rect, so
 * their pointer-to-canvas math stays correct without knowing about zoom.
 *
 * `pan` is the translation in px of the canvas's top-left corner (transform
 * origin `0 0`), relative to its untransformed position.
 */
export interface Viewport {
  zoom: number;
  panX: number;
  panY: number;
}

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 4;
export const DEFAULT_VIEWPORT: Viewport = { zoom: 1, panX: 0, panY: 0 };

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/**
 * Zooms to `nextZoom` (clamped) keeping the point under `anchor` (px relative
 * to the container's top-left) fixed on screen.
 */
export function zoomAt(
  view: Viewport,
  nextZoom: number,
  anchor: { x: number; y: number },
): Viewport {
  const zoom = clampZoom(nextZoom);
  const ratio = zoom / view.zoom;
  return {
    zoom,
    panX: anchor.x - (anchor.x - view.panX) * ratio,
    panY: anchor.y - (anchor.y - view.panY) * ratio,
  };
}

export function panBy(view: Viewport, dx: number, dy: number): Viewport {
  return { ...view, panX: view.panX + dx, panY: view.panY + dy };
}

/** Multiplicative zoom factor for a ctrl/cmd+wheel (or pinch, which browsers report as ctrl+wheel) `deltaY`. */
export function wheelZoomFactor(deltaY: number): number {
  return Math.exp(-deltaY * 0.01);
}

export function isDefaultViewport(view: Viewport): boolean {
  return view.zoom === 1 && view.panX === 0 && view.panY === 0;
}

/**
 * Only the pan is a CSS transform. Zoom is applied by sizing the layer to
 * `zoom` times the container (see `viewportLayerSize`), so the slide re-fits
 * and re-rasterizes at its true size; a `scale()` transform would stretch an
 * already-rasterized bitmap and look grainy around text. Whole-pixel
 * translation avoids resampling glyph edges (wheel deltas are fractional).
 */
export function viewportTransform(view: Viewport): string | undefined {
  return view.panX === 0 && view.panY === 0
    ? undefined
    : `translate(${Math.round(view.panX)}px, ${Math.round(view.panY)}px)`;
}

export function viewportLayerSize(view: Viewport): string {
  return `${view.zoom * 100}%`;
}
