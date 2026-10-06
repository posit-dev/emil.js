import { describe, expect, test } from 'vitest';
import { parseFontStack, pptxFont } from '../src/export/pptxFonts.js';

describe('parseFontStack', () => {
  test('splits a stack and strips quotes', () => {
    expect(parseFontStack(`"Inter", 'Open Sans' , sans-serif`)).toEqual([
      'Inter',
      'Open Sans',
      'sans-serif',
    ]);
  });
});

describe('pptxFont', () => {
  test('keeps a standard font that leads the stack, case-insensitively', () => {
    expect(pptxFont('georgia, serif')).toEqual({ face: 'Georgia' });
    expect(pptxFont('"Times New Roman", serif')).toEqual({
      face: 'Times New Roman',
    });
  });

  test('walks past a web font to the first standard one, noting the swap', () => {
    expect(pptxFont("'Fraunces', Georgia, serif")).toEqual({
      face: 'Georgia',
      replaced: 'Fraunces',
    });
  });

  test('falls back by generic keyword when no standard font is in the stack', () => {
    expect(pptxFont('Inter, sans-serif')).toEqual({
      face: 'Calibri',
      replaced: 'Inter',
    });
    expect(pptxFont('Fraunces, serif')).toEqual({
      face: 'Times New Roman',
      replaced: 'Fraunces',
    });
    expect(pptxFont('"JetBrains Mono", monospace')).toEqual({
      face: 'Courier New',
      replaced: 'JetBrains Mono',
    });
    expect(pptxFont('system-ui, -apple-system')).toEqual({
      face: 'Calibri',
      replaced: 'system-ui',
    });
  });

  test('defaults to Calibri with no standard font and no generic keyword', () => {
    expect(pptxFont('Inter')).toEqual({ face: 'Calibri', replaced: 'Inter' });
  });

  test('is undefined for an empty stack', () => {
    expect(pptxFont('')).toBeUndefined();
  });
});
