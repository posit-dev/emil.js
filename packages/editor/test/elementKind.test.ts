import { describe, expect, test } from 'vitest';
import { getElementKind, isImageElement } from '../src/elementKind.js';

function el(html: string): Element {
  const div = document.createElement('div');
  div.innerHTML = html;
  return div.firstElementChild!;
}

describe('getElementKind', () => {
  test('returns "unknown" for null', () => {
    expect(getElementKind(null)).toBe('unknown');
  });

  test('classifies a table as "table"', () => {
    expect(getElementKind(el('<table><tr><td>a</td></tr></table>'))).toBe(
      'table',
    );
  });

  test('classifies a paragraph wrapping only an image as "image"', () => {
    expect(getElementKind(el('<p><img src="a.png"></p>'))).toBe('image');
  });

  test.each(['h1', 'h2', 'p', 'ul', 'ol', 'dl', 'blockquote', 'pre', 'div'])(
    'classifies a plain <%s> as "text"',
    (tag) => {
      expect(getElementKind(el(`<${tag}>hello</${tag}>`))).toBe('text');
    },
  );

  test('classifies a paragraph with two images as "text", not "image"', () => {
    expect(
      getElementKind(el('<p><img src="a.png"><img src="b.png"></p>')),
    ).toBe('text');
  });

  test('classifies an unrecognized element as "unknown"', () => {
    expect(getElementKind(el('<video></video>'))).toBe('unknown');
  });
});

describe('isImageElement', () => {
  test('true for a <p> wrapping only an <img>', () => {
    expect(isImageElement(el('<p><img src="a.png"></p>'))).toBe(true);
  });

  test('false for a plain paragraph', () => {
    expect(isImageElement(el('<p>hello</p>'))).toBe(false);
  });
});
