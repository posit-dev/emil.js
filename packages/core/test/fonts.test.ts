import { describe, expect, test } from 'vitest';
import {
  fontFaceCss,
  fontHeadHtml,
  fontWarnings,
  googleFontCssUrl,
} from '../src/fonts.js';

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

describe('provider fonts', () => {
  test('builds a Google Fonts CSS2 URL (weights sorted, family encoded)', () => {
    expect(
      googleFontCssUrl({
        family: 'Open Sans',
        provider: 'google',
        weights: [700, 400],
      }),
    ).toBe(
      'https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;700&display=swap',
    );
  });

  test('defaults to weight 400 and display swap; italic uses the ital axis', () => {
    expect(googleFontCssUrl({ family: 'Inter', provider: 'google' })).toBe(
      'https://fonts.googleapis.com/css2?family=Inter:wght@400&display=swap',
    );
    expect(
      googleFontCssUrl({
        family: 'Inter',
        provider: 'google',
        weights: [400, 700],
        style: 'italic',
        display: 'optional',
      }),
    ).toBe(
      'https://fonts.googleapis.com/css2?family=Inter:ital,wght@1,400;1,700&display=optional',
    );
  });

  test('fontHeadHtml preconnects once and links each family, escaping &', () => {
    const html = fontHeadHtml([
      { family: 'Inter', provider: 'google' },
      { family: 'Lora', provider: 'google', weights: [500] },
      { family: 'Local', src: 'a.woff2' },
    ]);
    expect(html.match(/rel="preconnect"/g)).toHaveLength(2);
    expect(html.match(/rel="stylesheet"/g)).toHaveLength(2);
    expect(html).toContain('family=Lora:wght@500&amp;display=swap');
    expect(html).not.toContain('Local');
  });

  test('fontHeadHtml is empty without provider fonts; fontFaceCss skips them', () => {
    expect(fontHeadHtml([{ family: 'L', src: 'a.woff2' }])).toBe('');
    expect(fontFaceCss([{ family: 'Inter', provider: 'google' }])).toBe('');
    expect(fontWarnings([{ family: 'Inter', provider: 'google' }])).toEqual([]);
  });
});
