/**
 * Pure geometry for framing a slide's background image (issue #331): the
 * image's placement is a `Frame` in percent of the slide box, authored as the
 * `background-position` (`"X% Y%"`, the image's top-left) and `background-size`
 * (`"W% H%"`) frontmatter keys (SPEC A3). Unlike `geometry.ts`'s block `Box`,
 * nothing here is clamped: a background is free to be larger than the slide
 * (the usual `cover` case) or smaller (leaving the theme color showing), and
 * to sit partly off any edge.
 */
import type { Rect } from './geometry.js';

export interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type FrameHandle = 'nw' | 'ne' | 'sw' | 'se';

/** The smallest either dimension may shrink to, in percent. */
const MIN_SIZE = 2;

const PAIR = /^\s*(-?\d+(?:\.\d+)?)%\s+(-?\d+(?:\.\d+)?)%\s*$/;

function parsePair(value: string | undefined): [number, number] | null {
  const m = PAIR.exec(value ?? '');
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/** Read a frame from the two frontmatter values; `null` unless both are well-formed percent pairs. */
export function parseFrame(
  position: string | undefined,
  size: string | undefined,
): Frame | null {
  const p = parsePair(position);
  const s = parsePair(size);
  if (!p || !s) return null;
  return { x: p[0], y: p[1], w: s[0], h: s[1] };
}

function fmt(n: number): string {
  return `${Math.round(n * 100) / 100}%`;
}

/** Format a frame back to the `background-position`/`background-size` values. */
export function formatFrame(frame: Frame): { position: string; size: string } {
  return {
    position: `${fmt(frame.x)} ${fmt(frame.y)}`,
    size: `${fmt(frame.w)} ${fmt(frame.h)}`,
  };
}

/** The frame a `cover`, centered background resolves to for an image of the given natural size on a slide of the given size. */
export function coverFrame(
  image: { width: number; height: number },
  slide: { width: number; height: number },
): Frame {
  const scale = Math.max(
    slide.width / image.width,
    slide.height / image.height,
  );
  const w = ((image.width * scale) / slide.width) * 100;
  const h = ((image.height * scale) / slide.height) * 100;
  return { x: (100 - w) / 2, y: (100 - h) / 2, w, h };
}

/** Move-drag: `start` plus a pixel delta, measured against the cached slide `rect`. */
export function moveFrame(
  rect: Rect,
  start: Frame,
  dxPx: number,
  dyPx: number,
): Frame {
  return {
    ...start,
    x: start.x + (dxPx / rect.width) * 100,
    y: start.y + (dyPx / rect.height) * 100,
  };
}

/**
 * Corner resize with the opposite corner anchored. Matches `resizeBox`'s
 * image-block convention: both axes move freely by default, and
 * `lockAspectRatio` (Shift held) locks to `start`'s ratio with width driving
 * and height following.
 */
export function resizeFrame(
  rect: Rect,
  start: Frame,
  handle: FrameHandle,
  dxPx: number,
  dyPx: number,
  lockAspectRatio = false,
): Frame {
  const dx = (dxPx / rect.width) * 100;
  const dy = (dyPx / rect.height) * 100;
  const east = handle === 'ne' || handle === 'se';
  const south = handle === 'sw' || handle === 'se';
  let w = east ? start.w + dx : start.w - dx;
  let h: number;
  if (lockAspectRatio) {
    h = (w / start.w) * start.h;
  } else {
    h = south ? start.h + dy : start.h - dy;
  }
  w = Math.max(MIN_SIZE, w);
  h = Math.max(MIN_SIZE, h);
  return {
    w,
    h,
    x: east ? start.x : start.x + start.w - w,
    y: south ? start.y : start.y + start.h - h,
  };
}
