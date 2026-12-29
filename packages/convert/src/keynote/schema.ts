// Explicit field paths for the Keynote archive messages the converter reads.
// Every number here was confirmed against a fixture; nothing searches a message for "something
// that looks like" a geometry or a string. Message names follow the community iWork protos but
// only the field numbers are relied on.
import { at, num, ref, str, sub, subs } from './fields.js';
import type { KeyPackage, Message } from './iwa.js';

type Msg = Message | undefined;

// Payload (object) types.
export const TYPE = {
  document: 1,
  show: 2,
  slideNode: 4,
  slide: 5,
  placeholder: 7,
  slideStyle: 9,
  textStorage: 2001,
  shape: 2011,
  paragraphStyle: 2022,
  shapeStyle: 2025,
  image: 3005,
  imageMask: 3006,
} as const;

// Placeholder kinds (type 7, field 2).
export const KIND = { slideNumber: 1, title: 2, body: 3, object: 4 } as const;

export interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SlideSize {
  width: number;
  height: number;
}

export interface SlideEntry {
  index: number;
  nodeId: number;
  id: number;
  file: string | undefined;
  hidden: boolean;
}

export interface DocumentInfo extends SlideSize {
  theme: string | undefined;
  buildVersion: string | undefined;
  slides: SlideEntry[];
}

const round2 = (n: number): number => Math.round(n * 100) / 100;
export const pct = (n: number): string => String(round2(n));

// ---- document ----

/**
 * Document-level facts: slide size, theme, and the slides in presentation order.
 * Document.iwa root (type 1): field 2 = show ref, field 3.9 = theme/template identifier.
 * Show (type 2): field 3 = slide tree { 2 (repeated): slide node ref }, field 4 = size.
 * Slide node (type 4): field 2 = slide ref.
 */
export function readDocument(key: KeyPackage): DocumentInfo {
  const rootObj = [...key.objects.values()].find(
    (o) => o.type === TYPE.document,
  );
  if (!rootObj) throw new Error('no document root object (type 1) found');
  const doc = key.message(rootObj.id);
  const showId = ref(doc, 2);
  const show = key.message(showId);
  if (!show) throw new Error(`show object ${showId} not found`);
  const size = sub(show, 4);
  const slides = subs(sub(show, 3), 2).map((entry, index) => {
    const nodeId = num(entry, 1);
    const node = key.message(nodeId);
    const slideId = ref(node, 2);
    // Node field 4 is the skipped (hidden) flag, confirmed with fixtures/hidden-slide.key.
    return {
      index,
      nodeId,
      id: slideId,
      file: key.get(slideId)?.file,
      hidden: num(node, 4) === 1,
    };
  });
  return {
    width: num(size, 1),
    height: num(size, 2),
    theme: str(sub(doc, 3), 9),
    buildVersion: key.buildVersion,
    slides,
  };
}

// ---- geometry ----

/** Geometry message { 1: {x,y}, 2: {w,h} } -> frame, or undefined when it is empty (inherited). */
export function geometry(m: Msg): Frame | undefined {
  const pos = sub(m, 1);
  const size = sub(m, 2);
  if (!size || (num(size, 1) === 0 && num(size, 2) === 0)) return undefined;
  return { x: num(pos, 1), y: num(pos, 2), w: num(size, 1), h: num(size, 2) };
}

/**
 * The Drawable message of an object payload (it holds the geometry and the accessibility text).
 * Image and mask: payload.1. Shape / text box: payload.1.1. Placeholder: payload.1.1.1.
 */
export function drawableOf(type: number, m: Msg): Message | undefined {
  if (type === TYPE.image || type === TYPE.imageMask) return sub(m, 1);
  if (type === TYPE.shape) return at(m, 1, 1);
  if (type === TYPE.placeholder) return at(m, 1, 1, 1);
  return undefined;
}

export const frameOf = (type: number, m: Msg): Frame | undefined =>
  geometry(sub(drawableOf(type, m), 1));

/** Alt text of an image: drawable field 8 (accessibility description). */
export const altTextOf = (m: Msg): string => str(sub(m, 1), 8) ?? '';

export interface TextRefs {
  shapeStyle: number | undefined;
  storage: number | undefined;
  kind?: number;
}

/**
 * Style and text-storage ids of a text-bearing object.
 * Shape (2011):      style = 1.2.1, storage = 2.1
 * Placeholder (7):   style = 1.1.2.1, storage = 1.2.1, kind = 2
 */
export function textRefs(type: number, m: Msg): TextRefs {
  if (type === TYPE.placeholder) {
    return {
      shapeStyle: ref(at(m, 1, 1), 2) || undefined,
      storage: ref(sub(m, 1), 2) || undefined,
      kind: num(m, 2),
    };
  }
  return {
    shapeStyle: ref(sub(m, 1), 2) || undefined,
    storage: ref(m, 2) || undefined,
  };
}

/** Image data id (field 12 of the image payload), to match the `-<id>` suffix in Data/. */
export const imageDataId = (m: Msg): number => ref(m, 12);

// ---- colour and fill ----

const hex2 = (v: number): string =>
  Math.round(Math.max(0, Math.min(1, v)) * 255)
    .toString(16)
    .padStart(2, '0');

/** Colour message (r, g, b in 3, 4, 5; alpha in 6) -> CSS. */
export function colorCss(c: Msg): string | undefined {
  if (!c) return undefined;
  const a = num(c, 6, 1);
  const rgb = `#${hex2(num(c, 3))}${hex2(num(c, 4))}${hex2(num(c, 5))}`;
  return a >= 1 ? rgb : `${rgb}${hex2(a)}`;
}

/** Keynote gradient angle (radians, counter-clockwise from east) -> CSS degrees (0 = north, clockwise). */
export const cssAngle = (radians: number): number =>
  (((Math.round((radians * 180) / Math.PI) * -1 + 450) % 360) + 360) % 360;

export interface Fill {
  gradient?: string;
  color?: string;
}

/** Fill { 1: colour } or { 2: gradient { 2: stops[{ 1: colour, 2: position }], 5: { 2: angle } } } -> CSS. */
export function fillCss(fill: Msg): Fill | undefined {
  const grad = sub(fill, 2);
  if (grad) {
    const stops = subs(grad, 2).map(
      (s) => `${colorCss(sub(s, 1))} ${Math.round(num(s, 2) * 100)}%`,
    );
    return {
      gradient: `linear-gradient(${cssAngle(num(sub(grad, 5), 2))}deg, ${stops.join(', ')})`,
    };
  }
  const color = colorCss(sub(fill, 1));
  return color ? { color } : undefined;
}

/**
 * A fill as a CSS <image>, which is what emil.js's per-slide `background` accepts (SPEC A3: not a
 * plain colour). A solid colour becomes a flat gradient, which paints the same.
 */
export function backgroundImageCss(fill: Fill | undefined): string | undefined {
  if (!fill) return undefined;
  return (
    fill.gradient ??
    (fill.color ? `linear-gradient(${fill.color}, ${fill.color})` : undefined)
  );
}

// ---- text ----

/** CSS weight from a Keynote font name (test "semibold" before "bold"). */
export function weightOf(font: string, bold: number | boolean): number {
  if (/black|heavy/i.test(font)) return 800;
  if (/semibold|demi/i.test(font)) return 600;
  if (/bold/i.test(font)) return 700;
  if (/medium/i.test(font)) return 500;
  if (/light|thin/i.test(font)) return 300;
  return bold ? 700 : 400;
}

/** Style id of the first paragraph of a text storage message: storage.5 entries { 1: char index, 2: { 1: style id } }. */
export function firstParagraphStyle(storage: Msg): number | undefined {
  const first = subs(sub(storage, 5), 1)[0];
  return ref(first, 2) || undefined;
}

/** The text of a storage message (field 3). */
export const storageText = (m: Msg): string => str(m, 3) ?? '';

// ---- image window ----

export interface ImageFrames {
  frame: Frame;
  mask?: Frame | undefined;
}

export interface VisibleWindow {
  box: Frame;
  crop: string[];
  cropped: boolean;
}

/**
 * The visible window of an image: its frame intersected with its mask (a frame in the image's own
 * coordinates) and with the slide. Returns the box in slide coordinates plus the inset crop
 * (percent of the frame: left, top, right, bottom) that the clipping implies.
 */
export function visibleWindow(
  { frame, mask }: ImageFrames,
  slide: SlideSize,
): VisibleWindow {
  const { x, y, w, h } = frame;
  const m = mask ?? { x: 0, y: 0, w, h };
  const x0 = Math.max(x + m.x, 0);
  const y0 = Math.max(y + m.y, 0);
  const x1 = Math.min(x + m.x + m.w, slide.width);
  const y1 = Math.min(y + m.y + m.h, slide.height);
  const crop = [x0 - x, y0 - y, x + w - x1, y + h - y1].map((px, i) =>
    pct((px / (i % 2 ? h : w)) * 100),
  );
  return {
    box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
    crop,
    cropped: crop.some((c) => Number(c) > 0),
  };
}

/** Position attributes (percent of the slide) for an emil.js fenced div. */
export const frameAttrs = (
  { x, y, w, h }: Frame,
  slide: SlideSize,
): string[] => [
  `left=${pct((x / slide.width) * 100)}`,
  `top=${pct((y / slide.height) * 100)}`,
  `width=${pct((w / slide.width) * 100)}`,
  `height=${pct((h / slide.height) * 100)}`,
];
