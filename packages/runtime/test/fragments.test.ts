import { afterEach, describe, expect, test } from 'vitest';
import { applyFragmentStep, getFragments } from '../src/fragments.js';
import { cleanup } from './support.js';

afterEach(cleanup);

describe('fragment ordering', () => {
  test('orders by explicit index, then document order', () => {
    const slide = document.createElement('section');
    slide.innerHTML = `
      <p data-fragment id="a">a</p>
      <p data-fragment data-fragment-index="1" id="b">b</p>
      <p data-fragment data-fragment-index="0" id="c">c</p>
    `;
    // c (0), b (1), then a (no index -> after, document order)
    expect(getFragments(slide).map((f) => f.id)).toEqual(['c', 'b', 'a']);
  });

  test('applyFragmentStep hides at/after the step', () => {
    const slide = document.createElement('section');
    slide.innerHTML = `<p data-fragment>1</p><p data-fragment>2</p>`;
    applyFragmentStep(slide, 1);
    const frags = slide.querySelectorAll('[data-fragment]');
    expect(frags[0]!.hasAttribute('data-emiljs-fragment-hidden')).toBe(false);
    expect(frags[1]!.hasAttribute('data-emiljs-fragment-hidden')).toBe(true);
  });
});
