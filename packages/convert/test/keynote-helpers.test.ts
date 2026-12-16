import { describe, expect, it } from 'vitest';
import { at, num, ref, str, sub, subs } from '../src/keynote/fields.js';
import {
  backgroundImageCss,
  colorCss,
  cssAngle,
  fillCss,
  frameAttrs,
  geometry,
  visibleWindow,
  weightOf,
} from '../src/keynote/schema.js';
import { f32, f64, msg, parsed, text, varint } from './encode.js';

describe('field helpers', () => {
  it('num reads varint, float32 and float64, with a fallback', () => {
    const m = parsed({ 1: varint(7), 2: f32(1.5), 3: f64(2.25) });
    expect(num(m, 1)).toBe(7);
    expect(num(m, 2)).toBe(1.5);
    expect(num(m, 3)).toBe(2.25);
    expect(num(m, 9)).toBe(0);
    expect(num(m, 9, 4)).toBe(4);
  });

  it('num treats a zero float written as a varint like a zero float32', () => {
    expect(num(parsed({ 1: varint(0) }), 1)).toBe(0);
    expect(num(parsed({ 1: f32(0) }), 1)).toBe(0);
  });

  it('sub, subs, at, str and ref walk nested messages', () => {
    const m = parsed({
      1: msg({ 1: varint(42), 2: text('hi') }),
      2: [msg({ 1: varint(1) }), msg({ 1: varint(2) })],
      3: msg({ 1: msg({ 1: varint(9) }) }),
    });
    expect(num(sub(m, 1), 1)).toBe(42);
    expect(str(sub(m, 1), 2)).toBe('hi');
    expect(subs(m, 2).map((x) => num(x, 1))).toEqual([1, 2]);
    expect(num(at(m, 3, 1), 1)).toBe(9);
    expect(ref(m, 3)).toBe(0); // 3.1 is a message, not a varint id
    expect(sub(m, 99)).toBeUndefined();
    expect(at(m, 99, 1)).toBeUndefined();
  });
});

describe('geometry, colour and fill', () => {
  it('geometry reads a frame and treats an empty one as inherited', () => {
    const g = parsed({
      1: msg({ 1: f32(100), 2: f32(259) }),
      2: msg({ 1: f32(1720), 2: f32(305) }),
    });
    expect(geometry(g)).toEqual({ x: 100, y: 259, w: 1720, h: 305 });
    expect(geometry(parsed({ 1: msg({}), 2: msg({}) }))).toBeUndefined();
    expect(geometry(undefined)).toBeUndefined();
  });

  it('geometry keeps a negative origin (an image bleeding off the slide)', () => {
    const g = parsed({
      1: msg({ 1: f32(0), 2: f32(-60) }),
      2: msg({ 1: f32(1920), 2: f32(1200) }),
    });
    expect(geometry(g)).toEqual({ x: 0, y: -60, w: 1920, h: 1200 });
  });

  it('colorCss builds hex and adds alpha only when translucent', () => {
    expect(
      colorCss(parsed({ 3: f32(1), 4: f32(0), 5: f32(0.5), 6: f32(1) })),
    ).toBe('#ff0080');
    expect(
      colorCss(parsed({ 3: f32(0), 4: f32(0), 5: f32(0), 6: f32(0.5) })),
    ).toBe('#00000080');
    expect(colorCss(parsed({ 3: varint(0), 4: varint(0), 5: varint(0) }))).toBe(
      '#000000',
    );
    expect(colorCss(undefined)).toBeUndefined();
  });

  it('cssAngle converts counter-clockwise-from-east radians to CSS degrees', () => {
    expect(cssAngle(0)).toBe(90); // east
    expect(cssAngle(Math.PI / 2)).toBe(0); // north
    expect(cssAngle(Math.PI)).toBe(270); // west
    expect(cssAngle((3 * Math.PI) / 2)).toBe(180); // south
    expect(cssAngle(-Math.PI / 2)).toBe(180);
  });

  it('fillCss reads a solid colour and a gradient with stops and angle', () => {
    const black = msg({ 3: f32(0), 4: f32(0), 5: f32(0), 6: f32(1) });
    const white = msg({ 3: f32(1), 4: f32(1), 5: f32(1), 6: f32(1) });
    expect(fillCss(parsed({ 1: black }))).toEqual({ color: '#000000' });
    const grad = parsed({
      2: msg({
        2: [msg({ 1: black, 2: f32(0) }), msg({ 1: white, 2: f32(1) })],
        5: msg({ 2: f32(Math.PI / 2) }),
      }),
    });
    expect(fillCss(grad)).toEqual({
      gradient: 'linear-gradient(0deg, #000000 0%, #ffffff 100%)',
    });
    expect(fillCss(parsed({}))).toBeUndefined();
  });

  it('backgroundImageCss turns a solid colour into a flat gradient (emil.js backgrounds are CSS images)', () => {
    expect(backgroundImageCss({ color: '#ffffff' })).toBe(
      'linear-gradient(#ffffff, #ffffff)',
    );
    expect(
      backgroundImageCss({
        gradient: 'linear-gradient(0deg, #000 0%, #fff 100%)',
      }),
    ).toBe('linear-gradient(0deg, #000 0%, #fff 100%)');
    expect(backgroundImageCss(undefined)).toBeUndefined();
    expect(backgroundImageCss({})).toBeUndefined();
  });

  it('weightOf tests semibold before bold', () => {
    expect(weightOf('Graphik-Semibold', 0)).toBe(600);
    expect(weightOf('Graphik-Bold', 0)).toBe(700);
    expect(weightOf('Graphik-Black', 0)).toBe(800);
    expect(weightOf('Graphik-Medium', 0)).toBe(500);
    expect(weightOf('Graphik-Light', 0)).toBe(300);
    expect(weightOf('Graphik-Regular', 0)).toBe(400);
    expect(weightOf('Graphik-Regular', 1)).toBe(700);
  });
});

describe('image window and frame attributes', () => {
  const slide = { width: 1920, height: 1080 };

  it('visibleWindow without a mask is the frame clipped to the slide', () => {
    const w = visibleWindow(
      { frame: { x: 0, y: -60, w: 1920, h: 1200 } },
      slide,
    );
    expect(w.box).toEqual({ x: 0, y: 0, w: 1920, h: 1080 });
    expect(w.crop).toEqual(['0', '5', '0', '5']);
    expect(w.cropped).toBe(true);
  });

  it('visibleWindow intersects the frame with its mask (mask in the image coordinate space)', () => {
    const w = visibleWindow(
      {
        frame: { x: 0, y: -60, w: 1920, h: 1200 },
        mask: { x: 0, y: 57, w: 1920, h: 1086 },
      },
      slide,
    );
    expect(w.box).toEqual({ x: 0, y: 0, w: 1920, h: 1080 });
    expect(w.cropped).toBe(true);
  });

  it('visibleWindow reports no crop for an image that fits', () => {
    const w = visibleWindow(
      { frame: { x: 100, y: 100, w: 400, h: 300 } },
      slide,
    );
    expect(w.box).toEqual({ x: 100, y: 100, w: 400, h: 300 });
    expect(w.cropped).toBe(false);
  });

  it('visibleWindow uses the slide size it is given, not a constant', () => {
    const w = visibleWindow(
      { frame: { x: 0, y: 0, w: 2000, h: 1000 } },
      { width: 1024, height: 768 },
    );
    expect(w.box).toEqual({ x: 0, y: 0, w: 1024, h: 768 });
  });

  it('frameAttrs are percentages of the slide', () => {
    expect(frameAttrs({ x: 960, y: 540, w: 480, h: 270 }, slide)).toEqual([
      'left=50',
      'top=50',
      'width=25',
      'height=25',
    ]);
    expect(
      frameAttrs(
        { x: 512, y: 0, w: 512, h: 768 },
        { width: 1024, height: 768 },
      ),
    ).toEqual(['left=50', 'top=0', 'width=50', 'height=100']);
  });
});
