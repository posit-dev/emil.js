import { describe, expect, test } from 'vitest';
import {
  formatGradient,
  formatImageUrl,
  parseGradient,
  parseImageUrl,
  sniffBackgroundKind,
} from '../src/background.js';

describe('sniffBackgroundKind', () => {
  test('empty/undefined (both fields unset) defaults to color', () => {
    expect(sniffBackgroundKind(undefined, undefined)).toBe('color');
    expect(sniffBackgroundKind('', '')).toBe('color');
    expect(sniffBackgroundKind('   ', undefined)).toBe('color');
  });

  test('a set bgToken always means color, regardless of any stale background', () => {
    expect(sniffBackgroundKind(undefined, '#fff')).toBe('color');
    expect(sniffBackgroundKind('url(cover.jpg)', '#fff')).toBe('color');
  });

  test('a url(...) background value is image', () => {
    expect(sniffBackgroundKind('url(cover.jpg)', undefined)).toBe('image');
    expect(sniffBackgroundKind('url("cover.jpg")', undefined)).toBe('image');
  });

  test('a parseable gradient value is gradient', () => {
    expect(
      sniffBackgroundKind(
        'linear-gradient(180deg, #fff 0%, #000 100%)',
        undefined,
      ),
    ).toBe('gradient');
    expect(
      sniffBackgroundKind('radial-gradient(#fff 0%, #000 100%)', undefined),
    ).toBe('gradient');
  });

  test('a gradient-shaped value this editor cannot round-trip falls back to raw', () => {
    expect(
      sniffBackgroundKind('linear-gradient(to right, red, blue)', undefined),
    ).toBe('raw');
  });

  test('a bare color in background (legacy pre-#76 documents) is raw, not color', () => {
    // `background` can no longer hold a plain color (issue #76): it's applied
    // as `background-image`, which can't. A legacy value like this still
    // round-trips losslessly through the Raw CSS field; only new writes go
    // through `bgToken`.
    expect(sniffBackgroundKind('#fff', undefined)).toBe('raw');
    expect(sniffBackgroundKind('red', undefined)).toBe('raw');
  });

  test('anything else is raw', () => {
    expect(sniffBackgroundKind('conic-gradient(red, blue)', undefined)).toBe(
      'raw',
    );
    expect(sniffBackgroundKind('var(--emiljs-bg)', undefined)).toBe('raw');
  });
});

describe('parseGradient / formatGradient', () => {
  test('round-trips a linear gradient', () => {
    const value = 'linear-gradient(90deg, #ff0000 0%, #0000ff 100%)';
    const state = parseGradient(value);
    expect(state).toEqual({
      type: 'linear',
      angle: 90,
      stops: [
        { color: '#ff0000', position: 0 },
        { color: '#0000ff', position: 100 },
      ],
    });
    expect(formatGradient(state!)).toBe(value);
  });

  test('defaults a missing angle to 180deg', () => {
    const state = parseGradient('linear-gradient(#fff 0%, #000 100%)');
    expect(state?.angle).toBe(180);
  });

  test('round-trips a radial gradient (no angle)', () => {
    const value = 'radial-gradient(#fff 0%, #000 100%)';
    const state = parseGradient(value);
    expect(state).toEqual({
      type: 'radial',
      angle: 180,
      stops: [
        { color: '#fff', position: 0 },
        { color: '#000', position: 100 },
      ],
    });
    expect(formatGradient(state!)).toBe(value);
  });

  test('supports more than two stops', () => {
    const value = 'linear-gradient(0deg, red 0%, green 50%, blue 100%)';
    const state = parseGradient(value);
    expect(state?.stops).toHaveLength(3);
    expect(formatGradient(state!)).toBe(value);
  });

  test('returns null for a non-percent stop position', () => {
    expect(parseGradient('linear-gradient(red, blue 10px)')).toBeNull();
  });

  test('returns null for a non-gradient value', () => {
    expect(parseGradient('#fff')).toBeNull();
    expect(parseGradient('url(cover.jpg)')).toBeNull();
  });
});

describe('parseImageUrl / formatImageUrl', () => {
  test('unwraps a bare url()', () => {
    expect(parseImageUrl('url(cover.jpg)')).toBe('cover.jpg');
  });

  test('unwraps a single- or double-quoted url()', () => {
    expect(parseImageUrl('url("cover.jpg")')).toBe('cover.jpg');
    expect(parseImageUrl("url('cover.jpg')")).toBe('cover.jpg');
  });

  test('returns null for a non-url value', () => {
    expect(parseImageUrl('#fff')).toBeNull();
    expect(parseImageUrl('linear-gradient(red, blue)')).toBeNull();
  });

  test('formatImageUrl wraps a path in url(...)', () => {
    expect(formatImageUrl('cover.jpg')).toBe('url(cover.jpg)');
  });

  test('round-trips through format then parse', () => {
    expect(parseImageUrl(formatImageUrl('images/cover.jpg'))).toBe(
      'images/cover.jpg',
    );
  });
});
