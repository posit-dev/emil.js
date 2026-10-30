/**
 * Canvas viewport (issue #131): zoom resizes the canvas wrapper and pan offsets
 * it. Layout never depends on viewport size (DESIGN 5.2), so that is all that
 * changes; `DragResizeOverlay` and friends measure with `getBoundingClientRect`,
 * which already reports the zoomed and panned rect, so their pointer-to-canvas
 * math stays correct without knowing about zoom.
 *
 * Those overlays are `position: fixed` descendants of the wrapper and place
 * themselves in viewport px, so nothing on the wrapper may create a containing
 * block for fixed descendants (`transform`, `translate`, `filter`,
 * `will-change: transform`, `contain: paint`...): it would shift every overlay
 * by the wrapper's own origin and they would stop lining up with the slide.
 * Pan is therefore a relative `left`/`top` offset, never a transform.
 *
 * `pan` is the offset in px of the canvas's top-left corner from its unpanned
 * position.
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
 * Only the pan is an offset. Zoom is applied by sizing the layer to `zoom`
 * times the container (see `viewportLayerSize`), so the slide re-fits and
 * re-rasterizes at its true size; a `scale()` transform would stretch an
 * already-rasterized bitmap and look grainy around text. The layer is
 * `position: relative` and shifted with `left`/`top` rather than a
 * `translate()`, which would make it the containing block of the fixed
 * overlays (see the module comment). Whole-pixel offsets avoid resampling
 * glyph edges (wheel deltas are fractional).
 */
export function viewportOffset(view: Viewport): { left: number; top: number } {
  return { left: Math.round(view.panX), top: Math.round(view.panY) };
}

export function viewportLayerSize(view: Viewport): string {
  return `${view.zoom * 100}%`;
}
