import { describe, expect, test } from 'vitest';
import { fontFaceCss, fontWarnings } from '../src/fonts.js';

describe('fontFaceCss', () => {
  test('emits a @font-face rule with defaults', () => {
    expect(fontFaceCss([{ family: 'Fraunces', src: 'fonts/f.woff2' }])).toBe(
      [
        '@font-face {',
        '  font-family: "Fraunces";',
        '  src: url("fonts/f.woff2") format("woff2");',
        '  font-weight: 400;',
        '  font-style: normal;',
        '  font-display: swap;',
        '}',
      ].join('\n'),
    );
  });

  test('honours weight range, style, display and a src list', () => {
    const css = fontFaceCss([
      {
        family: 'Inter',
        src: ['a.woff2', 'theme:b.woff2'],
        weight: '400 900',
        style: 'italic',
        display: 'optional',
      },
    ]);
    expect(css).toContain(
      'src: url("a.woff2") format("woff2"), url("theme:b.woff2") format("woff2");',
    );
    expect(css).toContain('font-weight: 400 900;');
    expect(css).toContain('font-style: italic;');
    expect(css).toContain('font-display: optional;');
  });

  test('escapes quotes in the family and src', () => {
    const css = fontFaceCss([{ family: 'My "Font"', src: 'a b.woff2' }]);
    expect(css).toContain('font-family: "My \\"Font\\"";');
    expect(css).toContain('url("a b.woff2")');
  });

  test('skips invalid entries and keeps valid ones in order', () => {
    const css = fontFaceCss([
      { family: 'Bad', src: 'x.ttf' },
      { family: 'Good', src: 'y.woff2' },
    ]);
    expect(css).not.toContain('Bad');
    expect(css).toContain('"Good"');
  });

  test('returns an empty string when there are no fonts', () => {
    expect(fontFaceCss(undefined)).toBe('');
    expect(fontFaceCss([])).toBe('');
  });
});

describe('fontWarnings', () => {
  test('flags a non-woff2 source', () => {
    expect(fontWarnings([{ family: 'Bad', src: 'x.ttf' }])).toEqual([
      'fonts: skipping "Bad": `x.ttf` is not a .woff2 file (convert it to woff2)',
    ]);
  });

  test('flags a bad weight, style and display', () => {
    const w = (f: object) =>
      fontWarnings([{ family: 'F', src: 'a.woff2', ...f }]);
    expect(w({ weight: 'bold' })[0]).toContain('invalid `weight`');
    expect(w({ style: 'oblique' })[0]).toContain('invalid `style`');
    expect(w({ display: 'now' })[0]).toContain('invalid `display`');
  });

  test('is empty for valid or absent fonts', () => {
    expect(fontWarnings([{ family: 'F', src: 'a.woff2' }])).toEqual([]);
    expect(fontWarnings(undefined)).toEqual([]);
  });
});
