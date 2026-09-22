/**
 * Pure pointer-arithmetic for M7.b drag/resize (ROADMAP Stage 7, editor.md
 * §3), independent of React and the DOM so it is unit-testable with fabricated
 * numbers. Per the stage's performance requirement, the caller measures the
 * slide's viewport rect exactly **once** per gesture (at pointerdown) and
 * caches it; every subsequent pointermove computes the next box via these
 * functions against that cached `Rect`, never re-reading layout mid-drag
 * (`getBoundingClientRect` forces a synchronous reflow).
 *
 * `Box` mirrors `@emiljs/core`'s `ElementPosition` (SPEC A13) but with all
 * four axes required: a drag/resize gesture always establishes (or replaces)
 * the full box, even for a block with no prior position attributes.
 */

/** A viewport rect in CSS pixels, as `Element.getBoundingClientRect()` returns. */
export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A block's placement as canvas-relative percentages (0-100), all axes set. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type ResizeHandle = 'nw' | 'ne' | 'sw' | 'se';

/** The smallest a dimension may shrink to while resizing, in percent. */
const MIN_SIZE = 2;

function clampPercent(n: number): number {
  return Math.min(100, Math.max(0, n));
}

/** Express `inner`'s position/size as percentages of `outer` (both viewport rects). */
export function rectToBox(outer: Rect, inner: Rect): Box {
  return {
    x: clampPercent(((inner.left - outer.left) / outer.width) * 100),
    y: clampPercent(((inner.top - outer.top) / outer.height) * 100),
    w: clampPercent((inner.width / outer.width) * 100),
    h: clampPercent((inner.height / outer.height) * 100),
  };
}

/** Convert a percent `Box` (relative to `outer`) back to a viewport-px rect. */
export function boxToRect(outer: Rect, box: Box): Rect {
  return {
    left: outer.left + (box.x / 100) * outer.width,
    top: outer.top + (box.y / 100) * outer.height,
    width: (box.w / 100) * outer.width,
    height: (box.h / 100) * outer.height,
  };
}

/**
 * Apply a move-drag: `start` plus a pixel delta (measured against the cached
 * `rect`, converted to percent), width/height unchanged.
 */
export function dragBox(
  rect: Rect,
  start: Box,
  dxPx: number,
  dyPx: number,
): Box {
  const dxPct = (dxPx / rect.width) * 100;
  const dyPct = (dyPx / rect.height) * 100;
  return {
    x: clampPercent(start.x + dxPct),
    y: clampPercent(start.y + dyPct),
    w: start.w,
    h: start.h,
  };
}

/**
 * Apply a corner resize: `nw`/`ne`/`sw`/`se` grow/shrink width and height from
 * that corner, moving `x`/`y` only for the edges the corner touches.
 *
 * `minSize` floors the result so a block never shrinks past a caller-supplied
 * content minimum (e.g. the text's own unwrapped size) instead of the flat
 * `MIN_SIZE` fallback; when the corner being dragged would also move `x`/`y`
 * (`nw`/`ne`/`sw`), clamping `w`/`h` up to the floor re-derives that edge from
 * the *other* corner staying fixed, so the box still floors at the right
 * position instead of just growing past the pointer.
 */
export function resizeBox(
  rect: Rect,
  start: Box,
  handle: ResizeHandle,
  dxPx: number,
  dyPx: number,
  minSize: { w: number; h: number } = { w: MIN_SIZE, h: MIN_SIZE },
): Box {
  const dxPct = (dxPx / rect.width) * 100;
  const dyPct = (dyPx / rect.height) * 100;
  let { x, y, w, h } = start;

  if (handle === 'se' || handle === 'ne') {
    w = start.w + dxPct;
  } else {
    w = start.w - dxPct;
    x = start.x + dxPct;
  }
  if (handle === 'se' || handle === 'sw') {
    h = start.h + dyPct;
  } else {
    h = start.h - dyPct;
    y = start.y + dyPct;
  }

  const minW = Math.max(MIN_SIZE, minSize.w);
  const minH = Math.max(MIN_SIZE, minSize.h);
  if (w < minW) {
    if (handle === 'nw' || handle === 'sw') x -= minW - w;
    w = minW;
  }
  if (h < minH) {
    if (handle === 'nw' || handle === 'ne') y -= minH - h;
    h = minH;
  }
  return {
    x: clampPercent(x),
    y: clampPercent(y),
    w: clampPercent(w),
    h: clampPercent(h),
  };
}
