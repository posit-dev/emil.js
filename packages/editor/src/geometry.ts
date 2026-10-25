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

/**
 * A block's placement as canvas-relative percentages (0-100), all axes set,
 * plus `r`, its rotation in degrees (SPEC A13, issue #207) -- always carried
 * forward even by a plain move/resize gesture that doesn't touch rotation,
 * the same way `w`/`h` are carried forward by a plain move.
 */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}

export type ResizeHandle = 'nw' | 'ne' | 'sw' | 'se';

/** The smallest a dimension may shrink to while resizing, in percent. */
const MIN_SIZE = 2;

/** Rotate-handle drag snaps to this many degrees while Shift is held (issue #207). */
const ROTATE_SNAP_DEG = 15;

/**
 * Floors a size (`w`/`h`) at 0 -- a dimension can never be negative -- and
 * caps it at 100, the canvas's own full span.
 */
function clampSize(n: number): number {
  return Math.min(100, Math.max(0, n));
}

/**
 * Caps a position (`x`/`y`) at 100 but deliberately has no lower floor: a
 * block bleeding off the canvas's top/left edge is exactly as valid as one
 * bleeding off the bottom/right (DESIGN 5.6's `allow-overflow`/bleed
 * classes), so unlike `clampSize` this must never `Math.max(0, n)` the
 * result -- doing so is what made the top/left edge behave differently from
 * the bottom/right in the first place (issue #327).
 */
function clampPosition(n: number): number {
  return Math.min(100, n);
}

/**
 * Express `inner`'s position/size as percentages of `outer` (both viewport
 * rects). `r` is always 0 here: this path only ever runs for a block with no
 * authored position yet (`useBlockBoxes`'s fallback to the natural in-flow
 * rect), which by definition carries no rotation either.
 */
export function rectToBox(outer: Rect, inner: Rect): Box {
  return {
    x: clampPosition(((inner.left - outer.left) / outer.width) * 100),
    y: clampPosition(((inner.top - outer.top) / outer.height) * 100),
    w: clampSize((inner.width / outer.width) * 100),
    h: clampSize((inner.height / outer.height) * 100),
    r: 0,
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
 * `rect`, converted to percent), width/height unchanged. Deliberately doesn't
 * keep the whole box on-canvas the way `resizeBox` now does: a move's
 * overflow is a direct, visible 1:1 consequence of where the pointer actually
 * is (unlike a locked resize's, which the ratio math can grow past an edge
 * in a way the user didn't directly drag to), and moving a block partway
 * off-canvas is an existing, intentional capability (the bleed-oriented
 * classes/`allow-overflow`, DESIGN 5.6, lean on exactly this).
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
    x: clampPosition(start.x + dxPct),
    y: clampPosition(start.y + dyPct),
    w: start.w,
    h: start.h,
    r: start.r,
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
 *
 * `lockAspectRatio` (issue #205), when true, locks `w`/`h` to the ratio the
 * box *already has* at `start` (not the block's own natural/intrinsic pixel
 * ratio, which the box may not currently match -- e.g. after a previous
 * free resize) -- the opposite corner from `handle` still stays anchored,
 * but width alone drives the resize (every `ResizeHandle` touches an e/w
 * edge) and height is derived from it, deterministically, rather than
 * picking a driving axis from the pointer's own dx/dy. This mirrors
 * `quarto-revealjs-editable`'s `capabilities.js` `resize` capability (the
 * same Shift-to-lock convention, applied to any element kind there, not
 * just images): simple and jitter-free, since there's no per-pointermove
 * choice of which axis "wins" to flip-flop on a diagonal-ish drag.
 */
export function resizeBox(
  rect: Rect,
  start: Box,
  handle: ResizeHandle,
  dxPx: number,
  dyPx: number,
  minSize: { w: number; h: number } = { w: MIN_SIZE, h: MIN_SIZE },
  lockAspectRatio?: boolean,
): Box {
  const dxPct = (dxPx / rect.width) * 100;
  const dyPct = (dyPx / rect.height) * 100;
  let { x, y, w, h } = start;

  if (lockAspectRatio) {
    const pctRatio = start.w / start.h;
    w = handle === 'se' || handle === 'ne' ? start.w + dxPct : start.w - dxPct;
    h = w / pctRatio;
    if (handle === 'nw' || handle === 'sw') x = start.x + (start.w - w);
    if (handle === 'nw' || handle === 'ne') y = start.y + (start.h - h);
  } else {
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

  // Clamp the *dragged* corner (not each axis independently) to the canvas's
  // far (100%) edge: clamping `w`/`h` to [0, 100] on their own, as a plain
  // `clampSize` would, still lets the box's far edge land past 100 whenever
  // the other edge starts anywhere past 0 (e.g. `y: 8, h: 100` clamps to
  // itself even though `y + h` is 108) -- the slide clips anything past its
  // own edges, so that silently crops the block/image instead of resizing
  // it. `clampPosition` has no lower floor, so dragging the `nw`/`ne`/`sw`
  // corner up/left is free to bleed past the near (0%) edge the same way
  // `dragBox` already can (issue #327) -- the anchor corner (opposite
  // `handle`) never moves during this gesture, so it's still exactly
  // `start`'s own corresponding corner; clamping the dragged corner's
  // position into the canvas and re-deriving `w`/`h`/`x`/`y` from *that*
  // (rather than clamping sizes first and positions second, which can't
  // express "shrink to fit" the way clamping a position can) keeps the
  // anchor fixed and the box's far edge on-canvas.
  const anchorX =
    handle === 'nw' || handle === 'sw' ? start.x + start.w : start.x;
  const anchorY =
    handle === 'nw' || handle === 'ne' ? start.y + start.h : start.y;
  const draggedX = clampPosition(
    handle === 'nw' || handle === 'sw' ? x : x + w,
  );
  const draggedY = clampPosition(
    handle === 'nw' || handle === 'ne' ? y : y + h,
  );
  return {
    x: Math.min(anchorX, draggedX),
    y: Math.min(anchorY, draggedY),
    w: Math.abs(draggedX - anchorX),
    h: Math.abs(draggedY - anchorY),
    r: start.r,
  };
}

/**
 * The smallest box containing every box in `boxes` (issue #138's group
 * resize frame), ignoring rotation. `r` is 0: the frame itself never rotates.
 */
export function groupBounds(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.w));
  const bottom = Math.max(...boxes.map((b) => b.y + b.h));
  return { x, y, w: right - x, h: bottom - y, r: 0 };
}

/**
 * Scale `box` along with its group's frame as the frame goes from `from` to
 * `to` (issue #138): the box keeps its relative position and size inside the
 * frame, so a group resize preserves every member's offsets proportionally.
 * A zero-width/height `from` axis leaves that axis's scale at 1.
 */
export function scaleBoxInGroup(box: Box, from: Box, to: Box): Box {
  const sx = from.w > 0 ? to.w / from.w : 1;
  const sy = from.h > 0 ? to.h / from.h : 1;
  return {
    x: to.x + (box.x - from.x) * sx,
    y: to.y + (box.y - from.y) * sy,
    w: box.w * sx,
    h: box.h * sy,
    r: box.r,
  };
}

export type AlignAction =
  'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

export type DistributeAxis = 'horizontal' | 'vertical';

/** Edges of an axis-aligned region, as slide percentages. */
export interface Edges {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * The axis-aligned bounds of `box` once rotated about its own center (issue
 * #372), in slide percentages. The rotation happens in pixel space, so
 * `slide`'s aspect ratio matters (a 16:9 slide stretches a percent of width
 * and a percent of height differently); only `slide.width`/`height` are used.
 */
export function rotatedBounds(box: Box, slide: Rect): Edges {
  const rad = (box.r * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  // Height-over-width of the slide; 1 for an unmeasured (zero-size) rect.
  const aspect =
    slide.width > 0 && slide.height > 0 ? slide.height / slide.width : 1;
  const halfW = (box.w * cos + box.h * aspect * sin) / 2;
  const halfH = ((box.w / aspect) * sin + box.h * cos) / 2;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  return {
    left: cx - halfW,
    top: cy - halfH,
    right: cx + halfW,
    bottom: cy + halfH,
  };
}

function edgesOf(boxes: Box[], slide: Rect): Edges[] {
  return boxes.map((b) => rotatedBounds(b, slide));
}

/**
 * Align every box in `boxes` to one edge or center line (issue #372), by its
 * rotated bounding box. A single box aligns to the slide; several align to
 * the bounds of the selection, as in other editors. Size and rotation are
 * untouched, only `x`/`y` move.
 */
export function alignBoxes(
  boxes: Box[],
  action: AlignAction,
  slide: Rect,
): Box[] {
  const edges = edgesOf(boxes, slide);
  const ref: Edges =
    boxes.length === 1
      ? { left: 0, top: 0, right: 100, bottom: 100 }
      : {
          left: Math.min(...edges.map((e) => e.left)),
          top: Math.min(...edges.map((e) => e.top)),
          right: Math.max(...edges.map((e) => e.right)),
          bottom: Math.max(...edges.map((e) => e.bottom)),
        };
  return boxes.map((box, i) => {
    const e = edges[i]!;
    switch (action) {
      case 'left':
        return { ...box, x: box.x + ref.left - e.left };
      case 'right':
        return { ...box, x: box.x + ref.right - e.right };
      case 'center':
        return {
          ...box,
          x: box.x + (ref.left + ref.right) / 2 - (e.left + e.right) / 2,
        };
      case 'top':
        return { ...box, y: box.y + ref.top - e.top };
      case 'bottom':
        return { ...box, y: box.y + ref.bottom - e.bottom };
      case 'middle':
        return {
          ...box,
          y: box.y + (ref.top + ref.bottom) / 2 - (e.top + e.bottom) / 2,
        };
    }
  });
}

/**
 * Space three or more boxes evenly along `axis` (issue #372): the two
 * outermost (by rotated bounds) stay put and the gaps between neighbours
 * become equal. Returns the boxes in their original order; fewer than three
 * come back unchanged.
 */
export function distributeBoxes(
  boxes: Box[],
  axis: DistributeAxis,
  slide: Rect,
): Box[] {
  if (boxes.length < 3) return boxes;
  const edges = edgesOf(boxes, slide);
  const [lo, hi] =
    axis === 'horizontal'
      ? (['left', 'right'] as const)
      : (['top', 'bottom'] as const);
  const order = boxes
    .map((_, i) => i)
    .sort((a, b) => edges[a]![lo] - edges[b]![lo]);
  const first = edges[order[0]!]!;
  const last = edges[order[order.length - 1]!]!;
  const total = order.reduce(
    (sum, i) => sum + edges[i]![hi] - edges[i]![lo],
    0,
  );
  const gap = (last[hi] - first[lo] - total) / (order.length - 1);
  const next = [...boxes];
  let cursor = first[lo];
  for (const i of order) {
    const shift = cursor - edges[i]![lo];
    const box = boxes[i]!;
    next[i] =
      axis === 'horizontal'
        ? { ...box, x: box.x + shift }
        : { ...box, y: box.y + shift };
    cursor += edges[i]![hi] - edges[i]![lo] + gap;
  }
  return next;
}

/**
 * The angle (degrees, 0 = +x axis, clockwise like CSS `rotate()`) from
 * `(cx, cy)` to `(x, y)` -- exported so `DragResizeOverlay` can compute a
 * rotate gesture's starting angle (at pointerdown, around the box's own
 * center) with the same math `rotateBox` uses for every subsequent
 * pointermove.
 */
export function angleDeg(cx: number, cy: number, x: number, y: number): number {
  return (Math.atan2(y - cy, x - cx) * 180) / Math.PI;
}

/** Normalizes an angle in degrees to `[0, 360)`. */
function normalizeAngle(n: number): number {
  const wrapped = n % 360;
  return wrapped < 0 ? wrapped + 360 : wrapped;
}

/**
 * Apply a rotate-handle drag (issue #207): the box's own center (in viewport
 * px, measured once at gesture start like `rect`) is the pivot, and the new
 * rotation is `start.r` plus however far the pointer's own angle around that
 * center has moved since `startAngle` (also captured once at gesture start) --
 * not the pointer's raw angle itself, so the handle doesn't jump to point
 * exactly at the cursor the instant the gesture begins. `snap` (Shift held,
 * mirroring `resizeBox`'s `lockAspectRatio` Shift convention) rounds the
 * result to the nearest `ROTATE_SNAP_DEG` increment. Position/size are
 * unchanged -- only `r` moves.
 */
export function rotateBox(
  start: Box,
  centerX: number,
  centerY: number,
  startAngle: number,
  clientX: number,
  clientY: number,
  snap: boolean,
): Box {
  const currentAngle = angleDeg(centerX, centerY, clientX, clientY);
  let r = normalizeAngle(start.r + (currentAngle - startAngle));
  if (snap)
    r = normalizeAngle(Math.round(r / ROTATE_SNAP_DEG) * ROTATE_SNAP_DEG);
  return { ...start, r };
}

/**
 * An image's crop rectangle (SPEC A13, issue #209), as inset percentages
 * (0-100) from each of the image's own rendered edges -- mirrors
 * `ElementPosition.c` (`@emiljs/contract`) the same way `Box` mirrors
 * `ElementPosition`'s other axes.
 */
export interface CropBox {
  l: number;
  t: number;
  r: number;
  b: number;
}

export type CropHandle = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';

/** The smallest the visible (uncropped) region may shrink to on either axis, in percent. */
const MIN_CROP_VISIBLE = 5;

/**
 * Clamp an inset to `[0, 100 - MIN_CROP_VISIBLE - opposite]`: never negative,
 * and never so large (combined with the opposite edge's own inset) that the
 * visible region between them closes below `MIN_CROP_VISIBLE` percent.
 */
function clampInset(n: number, opposite: number): number {
  return Math.min(Math.max(0, n), 100 - MIN_CROP_VISIBLE - opposite);
}

/**
 * Apply a crop-handle drag (issue #209): each handle adjusts the inset(s) of
 * the edge(s) it sits on (an edge handle moves one inset, a corner handle
 * moves two), measured against the image's own cached rect the same way
 * `dragBox`/`resizeBox` measure against the slide's. Dragging a handle toward
 * the image's center grows that edge's inset (crops more away); dragging it
 * toward the edge shrinks it (crops less).
 */
export function resizeCropBox(
  rect: Rect,
  start: CropBox,
  handle: CropHandle,
  dxPx: number,
  dyPx: number,
): CropBox {
  const dxPct = (dxPx / rect.width) * 100;
  const dyPct = (dyPx / rect.height) * 100;
  let { l, t, r, b } = start;
  if (handle.includes('w')) l = clampInset(l + dxPct, r);
  if (handle.includes('e')) r = clampInset(r - dxPct, l);
  if (handle.includes('n')) t = clampInset(t + dyPct, b);
  if (handle.includes('s')) b = clampInset(b - dyPct, t);
  return { l, t, r, b };
}

/**
 * Resolve a crop rectangle into the `transform`/`transform-origin` values
 * `vocabulary.css` applies to the image itself (mirroring `render.ts`'s
 * identically-named helper, `@emiljs/core` being the renderer's own copy of
 * this same pure math -- see this file's header comment on `Box` mirroring
 * `ElementPosition`): scaling around the kept region's own center keeps that
 * point fixed on screen while the rest of the image zooms away from it
 * symmetrically, so no separate translation is needed. `ox`/`oy` default to
 * `50` (inert, since the matching scale is `1`) when that axis has no crop,
 * avoiding a division by zero.
 */
export function cropTransform(crop: CropBox): {
  sx: number;
  sy: number;
  ox: number;
  oy: number;
} {
  const { l, t, r, b } = crop;
  return {
    sx: 100 / (100 - l - r),
    sy: 100 / (100 - t - b),
    ox: l + r > 0 ? (100 * l) / (l + r) : 50,
    oy: t + b > 0 ? (100 * t) / (t + b) : 50,
  };
}
