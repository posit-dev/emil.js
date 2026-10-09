import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VIEWPORT,
  MAX_ZOOM,
  MIN_ZOOM,
  clampZoom,
  isDefaultViewport,
  panBy,
  viewportLayerSize,
  viewportTransform,
  wheelZoomFactor,
  zoomAt,
} from '../src/viewport.js';

describe('viewport', () => {
  it('clamps zoom to the allowed range', () => {
    expect(clampZoom(100)).toBe(MAX_ZOOM);
    expect(clampZoom(0.001)).toBe(MIN_ZOOM);
  });

  it('keeps the anchor point fixed on screen when zooming', () => {
    const anchor = { x: 200, y: 100 };
    const view = { zoom: 1.5, panX: 30, panY: -20 };
    const next = zoomAt(view, 3, anchor);
    // The canvas point under the anchor: (anchor - pan) / zoom.
    const before = {
      x: (anchor.x - view.panX) / view.zoom,
      y: (anchor.y - view.panY) / view.zoom,
    };
    const after = {
      x: (anchor.x - next.panX) / next.zoom,
      y: (anchor.y - next.panY) / next.zoom,
    };
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('pans by a delta', () => {
    expect(panBy(DEFAULT_VIEWPORT, 5, -7)).toEqual({
      zoom: 1,
      panX: 5,
      panY: -7,
    });
  });

  it('zooms in for negative wheel deltas and out for positive', () => {
    expect(wheelZoomFactor(-10)).toBeGreaterThan(1);
    expect(wheelZoomFactor(10)).toBeLessThan(1);
  });

  it('emits no transform at the default viewport', () => {
    expect(isDefaultViewport(DEFAULT_VIEWPORT)).toBe(true);
    expect(viewportTransform(DEFAULT_VIEWPORT)).toBeUndefined();
    expect(viewportTransform({ zoom: 2, panX: 4.4, panY: 6 })).toBe(
      'translate(4px, 6px)',
    );
    expect(viewportLayerSize({ zoom: 2, panX: 0, panY: 0 })).toBe('200%');
  });
});
