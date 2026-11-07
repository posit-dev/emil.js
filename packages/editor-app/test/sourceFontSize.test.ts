import { describe, expect, it } from 'vitest';
import {
  MAX_SOURCE_FONT_PX,
  MIN_SOURCE_FONT_PX,
  stepSourceFont,
} from '../src/sourceFontSize.js';

describe('stepSourceFont', () => {
  it('steps by the delta', () => {
    expect(stepSourceFont(13, 1)).toBe(14);
    expect(stepSourceFont(13, -1)).toBe(12);
  });
  it('clamps to the range', () => {
    expect(stepSourceFont(MAX_SOURCE_FONT_PX, 1)).toBe(MAX_SOURCE_FONT_PX);
    expect(stepSourceFont(MIN_SOURCE_FONT_PX, -1)).toBe(MIN_SOURCE_FONT_PX);
  });
});
