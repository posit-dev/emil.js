/**
 * M7.b pure arithmetic (ROADMAP Stage 7): fabricated rects/deltas, no DOM.
 */
import { describe, expect, test } from 'vitest';
import {
  alignBoxes,
  angleDeg,
  boxToRect,
  cropTransform,
  distributeBoxes,
  dragBox,
  rotatedBounds,
  groupBounds,
  rectToBox,
  resizeBox,
  resizeCropBox,
  rotateBox,
  scaleBoxInGroup,
} from '../src/geometry.js';

const SLIDE_RECT = { left: 100, top: 50, width: 1280, height: 720 };

describe('rectToBox / boxToRect', () => {
  test('rectToBox expresses an inner rect as percent of the outer rect', () => {
    const inner = { left: 100 + 128, top: 50 + 72, width: 128, height: 72 };
    expect(rectToBox(SLIDE_RECT, inner)).toEqual({
      x: 10,
      y: 10,
      w: 10,
      h: 10,
      r: 0,
    });
  });

  test('boxToRect is the inverse of rectToBox', () => {
    const box = { x: 25, y: 25, w: 50, h: 50, r: 0 };
    const rect = boxToRect(SLIDE_RECT, box);
    expect(rectToBox(SLIDE_RECT, rect)).toEqual(box);
  });

  test('rectToBox lets x/y go negative (bleeding off the top/left) but caps w/h at 100', () => {
    const inner = { left: -1000, top: -1000, width: 5000, height: 5000 };
    const box = rectToBox(SLIDE_RECT, inner);
    expect(box.x).toBeLessThan(0);
    expect(box.y).toBeLessThan(0);
    expect(box.w).toBe(100);
    expect(box.h).toBe(100);
  });
});

describe('dragBox', () => {
  test('a pixel delta becomes a percent delta on x/y, w/h/r unchanged', () => {
    const start = { x: 10, y: 10, w: 20, h: 20, r: 30 };
    // 128px = 10% of a 1280px-wide rect; 72px = 10% of a 720px-tall rect.
    const box = dragBox(SLIDE_RECT, start, 128, 72);
    expect(box).toEqual({ x: 20, y: 20, w: 20, h: 20, r: 30 });
  });

  test('bleeds off the top/left edge instead of stopping at 0 (issue #327)', () => {
    const start = { x: 5, y: 5, w: 20, h: 20, r: 0 };
    const box = dragBox(SLIDE_RECT, start, -10000, -10000);
    expect(box.x).toBeLessThan(0);
    expect(box.y).toBeLessThan(0);
  });

  test('still caps at the far (100%) edge', () => {
    const start = { x: 5, y: 5, w: 20, h: 20, r: 0 };
    const box = dragBox(SLIDE_RECT, start, 10000, 10000);
    expect(box.x).toBe(100);
    expect(box.y).toBe(100);
  });
});

describe('resizeBox', () => {
  const start = { x: 20, y: 20, w: 30, h: 30, r: 0 };

  test('se grows width/height from the fixed top-left corner', () => {
    const box = resizeBox(SLIDE_RECT, start, 'se', 128, 72);
    expect(box).toEqual({ x: 20, y: 20, w: 40, h: 40, r: 0 });
  });

  test('nw grows width/height while moving the top-left corner', () => {
    const box = resizeBox(SLIDE_RECT, start, 'nw', -128, -72);
    expect(box).toEqual({ x: 10, y: 10, w: 40, h: 40, r: 0 });
  });

  test('ne adjusts width and the top edge only', () => {
    const box = resizeBox(SLIDE_RECT, start, 'ne', 128, -72);
    expect(box).toEqual({ x: 20, y: 10, w: 40, h: 40, r: 0 });
  });

  test('sw adjusts height and the left edge only', () => {
    const box = resizeBox(SLIDE_RECT, start, 'sw', -128, 72);
    expect(box).toEqual({ x: 10, y: 20, w: 40, h: 40, r: 0 });
  });

  test('never shrinks below the minimum size', () => {
    const box = resizeBox(SLIDE_RECT, start, 'se', -100000, -100000);
    expect(box.w).toBeGreaterThan(0);
    expect(box.h).toBeGreaterThan(0);
    expect(box.w).toBeLessThan(start.w);
  });

  test('carries rotation through unchanged', () => {
    const rotated = { ...start, r: 45 };
    const box = resizeBox(SLIDE_RECT, rotated, 'se', 128, 72);
    expect(box.r).toBe(45);
  });
});

describe('resizeBox never lets the box extend past the canvas edge', () => {
  // Regression: clamping each axis independently to [0, 100] (a bare
  // `clampPercent`) still lets the box's far edge land past 100 whenever the
  // other edge starts anywhere past 0 -- e.g. `y: 7.86, h: 100` clamps to
  // itself even though `y + h` is 107.86. The slide clips anything past its
  // own edges, so that silently crops the block (an image, in the field
  // report this guards) instead of resizing it.
  const offsetStart = { x: 5, y: 7.86, w: 38, h: 50, r: 0 };

  test('se growing past the bottom edge floors h so y + h stays at 100, not just h', () => {
    const box = resizeBox(SLIDE_RECT, offsetStart, 'se', 0, 1000000);
    expect(box.y + box.h).toBeCloseTo(100);
    expect(box.h).toBeLessThanOrEqual(100);
    // The anchor (nw) corner never moved.
    expect(box.x).toBe(offsetStart.x);
    expect(box.y).toBe(offsetStart.y);
  });

  test('se growing past the right edge floors w so x + w stays at 100', () => {
    const box = resizeBox(SLIDE_RECT, offsetStart, 'se', 1000000, 0);
    expect(box.x + box.w).toBeCloseTo(100);
    expect(box.x).toBe(offsetStart.x);
    expect(box.y).toBe(offsetStart.y);
  });

  test('nw growing past the top-left edge bleeds past x=0, y=0 instead of flooring there (issue #327)', () => {
    const box = resizeBox(SLIDE_RECT, offsetStart, 'nw', -1000000, -1000000);
    expect(box.x).toBeLessThan(0);
    expect(box.y).toBeLessThan(0);
    // The anchor (se) corner never moved.
    expect(box.x + box.w).toBeCloseTo(offsetStart.x + offsetStart.w);
    expect(box.y + box.h).toBeCloseTo(offsetStart.y + offsetStart.h);
  });

  test('a locked (Shift-held) resize also stays on-canvas', () => {
    const box = resizeBox(
      SLIDE_RECT,
      offsetStart,
      'se',
      1000000,
      0,
      undefined,
      true,
    );
    expect(box.x + box.w).toBeLessThanOrEqual(100);
    expect(box.y + box.h).toBeLessThanOrEqual(100);
  });
});

describe('resizeBox with lockAspectRatio (issue #205)', () => {
  // A square canvas rect so percent-space ratios match real px ratios 1:1,
  // keeping the fixture numbers simple. A non-square start box (2:1) so a
  // locked resize's ratio (taken from the box itself, not an external image)
  // is distinguishable from a no-op.
  const SQUARE_RECT = { left: 0, top: 0, width: 1000, height: 1000 };
  const start = { x: 20, y: 20, w: 40, h: 20, r: 0 };

  test('se: width drives, height is derived from the box’s own 2:1 ratio', () => {
    const box = resizeBox(SQUARE_RECT, start, 'se', 100, 10, undefined, true);
    expect(box.w).toBeCloseTo(50);
    expect(box.h).toBeCloseTo(25);
    // The opposite (nw) corner stays put.
    expect(box.x).toBe(20);
    expect(box.y).toBe(20);
  });

  test('dy is ignored entirely while locked -- every handle touches an e/w edge', () => {
    // Same dx as above, wildly different dy: the result is identical,
    // matching `quarto-revealjs-editable`'s capabilities.js (width always
    // drives a locked corner resize, deterministically, with no per-move
    // choice of which axis "wins" that could flip-flop on a diagonal drag).
    const box = resizeBox(
      SQUARE_RECT,
      start,
      'se',
      100,
      100000,
      undefined,
      true,
    );
    expect(box.w).toBeCloseTo(50);
    expect(box.h).toBeCloseTo(25);
  });

  test('nw keeps the opposite (se) corner fixed while scaling proportionally', () => {
    const box = resizeBox(SQUARE_RECT, start, 'nw', -100, -10, undefined, true);
    expect(box.w).toBeCloseTo(50);
    expect(box.h).toBeCloseTo(25);
    // se corner (x+w, y+h) unchanged from start (60, 40).
    expect(box.x + box.w).toBeCloseTo(60);
    expect(box.y + box.h).toBeCloseTo(40);
  });

  test('ne keeps the opposite (sw) corner fixed', () => {
    const box = resizeBox(SQUARE_RECT, start, 'ne', 100, -10, undefined, true);
    expect(box.w).toBeCloseTo(50);
    expect(box.h).toBeCloseTo(25);
    // sw corner (x, y+h) unchanged from start (20, 40).
    expect(box.x).toBeCloseTo(20);
    expect(box.y + box.h).toBeCloseTo(40);
  });

  test('sw keeps the opposite (ne) corner fixed', () => {
    const box = resizeBox(SQUARE_RECT, start, 'sw', -100, 10, undefined, true);
    expect(box.w).toBeCloseTo(50);
    expect(box.h).toBeCloseTo(25);
    // ne corner (x+w, y) unchanged from start (60, 20).
    expect(box.x + box.w).toBeCloseTo(60);
    expect(box.y).toBeCloseTo(20);
  });

  test('omitting lockAspectRatio keeps free (independent) resize', () => {
    const box = resizeBox(SQUARE_RECT, start, 'se', 100, 10);
    expect(box.w).toBe(50);
    expect(box.h).toBe(21);
  });
});

describe('angleDeg', () => {
  test('0 degrees points along +x', () => {
    expect(angleDeg(0, 0, 10, 0)).toBeCloseTo(0);
  });

  test('90 degrees points along +y (clockwise, like CSS rotate())', () => {
    expect(angleDeg(0, 0, 0, 10)).toBeCloseTo(90);
  });

  test('-90 degrees points along -y', () => {
    expect(angleDeg(0, 0, 0, -10)).toBeCloseTo(-90);
  });
});

describe('rotateBox (issue #207)', () => {
  const start = { x: 20, y: 20, w: 40, h: 40, r: 0 };
  // Box center at (20+20, 20+20)% of a 1000x1000 rect -> (400, 400)px.
  const centerX = 400;
  const centerY = 400;

  test('rotating the pointer 90deg around the center adds 90deg to r', () => {
    const startAngle = angleDeg(centerX, centerY, centerX, centerY - 100); // pointer due "north"
    const box = rotateBox(
      start,
      centerX,
      centerY,
      startAngle,
      centerX + 100,
      centerY,
      false,
    );
    expect(box.r).toBeCloseTo(90);
  });

  test('result is normalized to [0, 360)', () => {
    const startAngle = angleDeg(centerX, centerY, centerX + 100, centerY);
    const box = rotateBox(
      { ...start, r: 350 },
      centerX,
      centerY,
      startAngle,
      centerX,
      centerY - 100,
      false,
    );
    expect(box.r).toBeGreaterThanOrEqual(0);
    expect(box.r).toBeLessThan(360);
    expect(box.r).toBeCloseTo(260);
  });

  test('snap rounds to the nearest 15deg increment while Shift is held', () => {
    const startAngle = angleDeg(centerX, centerY, centerX + 100, centerY);
    const box = rotateBox(
      start,
      centerX,
      centerY,
      startAngle,
      centerX + 70,
      centerY + 100,
      true,
    );
    expect(box.r % 15).toBeCloseTo(0);
  });

  test('position/size are unchanged, only r moves', () => {
    const startAngle = angleDeg(centerX, centerY, centerX + 100, centerY);
    const box = rotateBox(
      start,
      centerX,
      centerY,
      startAngle,
      centerX,
      centerY + 100,
      false,
    );
    expect(box.x).toBe(start.x);
    expect(box.y).toBe(start.y);
    expect(box.w).toBe(start.w);
    expect(box.h).toBe(start.h);
  });
});

describe('resizeCropBox (issue #209)', () => {
  // A 500x300px image rect, far from the slide rect's own origin/scale --
  // crop math is purely in the image's own percent space.
  const IMG_RECT = { left: 100, top: 50, width: 500, height: 300 };
  const start = { l: 0, t: 0, r: 0, b: 0 };

  test('dragging the west handle right increases the left inset', () => {
    const box = resizeCropBox(IMG_RECT, start, 'w', 50, 0);
    expect(box).toEqual({ l: 10, t: 0, r: 0, b: 0 });
  });

  test('dragging the east handle left increases the right inset', () => {
    const box = resizeCropBox(IMG_RECT, start, 'e', -50, 0);
    expect(box).toEqual({ l: 0, t: 0, r: 10, b: 0 });
  });

  test('dragging the north handle down increases the top inset', () => {
    const box = resizeCropBox(IMG_RECT, start, 'n', 0, 30);
    expect(box).toEqual({ l: 0, t: 10, r: 0, b: 0 });
  });

  test('dragging the south handle up increases the bottom inset', () => {
    const box = resizeCropBox(IMG_RECT, start, 's', 0, -30);
    expect(box).toEqual({ l: 0, t: 0, r: 0, b: 10 });
  });

  test('a corner handle moves both of its insets', () => {
    const box = resizeCropBox(IMG_RECT, start, 'se', -50, -30);
    expect(box).toEqual({ l: 0, t: 0, r: 10, b: 10 });
  });

  test('an inset never goes negative', () => {
    const box = resizeCropBox(IMG_RECT, start, 'w', -50, 0);
    expect(box.l).toBe(0);
  });

  test('an inset is clamped so the opposite pair never closes below the minimum visible region', () => {
    // Dragging `e` far enough left would otherwise push `r` past `100 - l`.
    const box = resizeCropBox(IMG_RECT, { ...start, l: 80 }, 'e', -500, 0);
    expect(box.r).toBe(15);
  });

  test('existing insets on the untouched edges are carried forward', () => {
    const box = resizeCropBox(
      IMG_RECT,
      { l: 5, t: 5, r: 5, b: 5 },
      'e',
      -10,
      0,
    );
    expect(box).toEqual({ l: 5, t: 5, r: 7, b: 5 });
  });
});

describe('cropTransform (issue #209)', () => {
  test('no crop resolves to an inert scale', () => {
    expect(cropTransform({ l: 0, t: 0, r: 0, b: 0 })).toEqual({
      sx: 1,
      sy: 1,
      ox: 50,
      oy: 50,
    });
  });

  test('a symmetric crop scales evenly around the center', () => {
    expect(cropTransform({ l: 25, t: 0, r: 25, b: 0 })).toEqual({
      sx: 2,
      sy: 1,
      ox: 50,
      oy: 50,
    });
  });

  test("an asymmetric crop scales around the kept region's own center", () => {
    const { sx, ox } = cropTransform({ l: 0, t: 0, r: 50, b: 0 });
    expect(sx).toBe(2);
    expect(ox).toBe(0);
  });
});

describe('groupBounds / scaleBoxInGroup (issue #138)', () => {
  const a = { x: 10, y: 10, w: 20, h: 10, r: 0 };
  const b = { x: 50, y: 30, w: 20, h: 20, r: 15 };

  test('groupBounds is the smallest box containing every member', () => {
    expect(groupBounds([a, b])).toEqual({ x: 10, y: 10, w: 60, h: 40, r: 0 });
  });

  test('scaling the frame by 2 from its corner doubles offsets and sizes', () => {
    const from = groupBounds([a, b]);
    const to = { ...from, w: 120, h: 80 };
    expect(scaleBoxInGroup(b, from, to)).toEqual({
      x: 90,
      y: 50,
      w: 40,
      h: 40,
      r: 15,
    });
  });

  test('an unchanged frame leaves the box as it was', () => {
    const from = groupBounds([a, b]);
    expect(scaleBoxInGroup(a, from, from)).toEqual(a);
  });

  test('a zero-size axis does not divide by zero', () => {
    const flat = { x: 0, y: 5, w: 10, h: 0, r: 0 };
    const out = scaleBoxInGroup(flat, flat, { ...flat, w: 20 });
    expect(out.h).toBe(0);
    expect(out.w).toBe(20);
  });
});

describe('alignBoxes / distributeBoxes / rotatedBounds (issue #372)', () => {
  const box = (x: number, y: number, w: number, h: number, r = 0) => ({
    x,
    y,
    w,
    h,
    r,
  });

  test('a single box aligns to the slide edges and center lines', () => {
    const b = box(10, 20, 30, 40);
    expect(alignBoxes([b], 'left', SLIDE_RECT)[0]).toMatchObject({ x: 0 });
    expect(alignBoxes([b], 'right', SLIDE_RECT)[0]).toMatchObject({ x: 70 });
    expect(alignBoxes([b], 'center', SLIDE_RECT)[0]).toMatchObject({ x: 35 });
    expect(alignBoxes([b], 'top', SLIDE_RECT)[0]).toMatchObject({ y: 0 });
    expect(alignBoxes([b], 'bottom', SLIDE_RECT)[0]).toMatchObject({ y: 60 });
    expect(alignBoxes([b], 'middle', SLIDE_RECT)[0]).toMatchObject({ y: 30 });
  });

  test('several boxes align to the selection bounds', () => {
    const a = box(10, 10, 20, 20);
    const b = box(50, 40, 10, 10);
    const [na, nb] = alignBoxes([a, b], 'right', SLIDE_RECT);
    expect(na!.x).toBe(40);
    expect(nb!.x).toBe(50);
  });

  test('a rotated box aligns by its rotated bounding box', () => {
    // 90 degrees about the center: 720px-tall box becomes 720px wide.
    const square = { left: 0, top: 0, width: 1000, height: 1000 };
    const b = box(40, 10, 20, 40, 90);
    const bounds = rotatedBounds(b, square);
    expect(bounds.left).toBeCloseTo(30);
    expect(bounds.right).toBeCloseTo(70);
    const [moved] = alignBoxes([b], 'left', square);
    expect(moved!.x).toBeCloseTo(10);
    expect(moved!.r).toBe(90);
  });

  test('distribute equalizes the gaps and keeps the outer boxes fixed', () => {
    const boxes = [box(0, 0, 10, 10), box(60, 0, 10, 10), box(40, 0, 10, 10)];
    const next = distributeBoxes(boxes, 'horizontal', SLIDE_RECT);
    expect(next[0]!.x).toBe(0);
    expect(next[2]!.x).toBeCloseTo(30);
    expect(next[1]!.x).toBe(60);
  });

  test('distribute needs three boxes', () => {
    const boxes = [box(0, 0, 10, 10), box(60, 0, 10, 10)];
    expect(distributeBoxes(boxes, 'vertical', SLIDE_RECT)).toEqual(boxes);
  });
});
