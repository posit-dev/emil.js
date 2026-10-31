import { afterEach, describe, expect, test } from 'vitest';
import { enhance } from '../src/deck.js';
import { snapshotSlide } from '../src/steps/plan.js';
import { PRINT_STYLE_ID, expandStepsForPrint } from '../src/steps/print.js';
import { STEPS_CSS } from '../src/style.js';
import { cleanup, makeDeck } from './support.js';

afterEach(cleanup);

/** A print-like page: no runtime, slides in a `.emiljs` container. */
function page(...slides: string[]): HTMLElement {
  const root = document.createElement('div');
  root.className = 'emiljs';
  root.setAttribute('data-mode', 'print');
  root.innerHTML = slides
    .map(
      (body, i) => `<section class="slide" id="s${i + 1}">${body}</section>`,
    )
    .join('');
  document.body.appendChild(root);
  return root;
}

const states = (el: Element) =>
  Array.from(el.querySelectorAll('[data-step]')).map((e) =>
    e.getAttribute('data-emiljs-step-state'),
  );

describe('snapshotSlide', () => {
  test('is a copy stamped at the step, and leaves the original alone', () => {
    const root = page(
      '<p data-step id="a">a</p><p data-step id="b">b</p><p>plain</p>',
    );
    const slide = root.querySelector('.slide') as HTMLElement;
    const before = slide.outerHTML;
    const copy = snapshotSlide(slide, 1);
    expect(states(copy)).toEqual(['current', 'before']);
    expect(copy.getAttribute('data-emiljs-step')).toBe('1');
    expect(slide.outerHTML).toBe(before);
    expect(copy).not.toBe(slide);
  });

  test('a copy of a live, stamped slide is restamped, not stacked on its old stamps', () => {
    const root = makeDeck({ count: 1 });
    root
      .querySelector('section.slide')!
      .insertAdjacentHTML(
        'beforeend',
        '<p data-step id="a">a</p><p data-step id="b">b</p>',
      );
    const deck = enhance(root, { instant: true });
    deck.nextStep();
    deck.nextStep(); // the live slide is at step 2
    const copy = snapshotSlide(
      root.querySelector('section.slide') as HTMLElement,
      0,
    );
    expect(states(copy)).toEqual(['before', 'before']);
    expect(copy.getAttribute('data-emiljs-step')).toBe('0');
  });

  test('follows grouping and widths, like the live deck', () => {
    const root = page(
      '<p data-step data-step-at="1" id="a">a</p><p data-step data-step-at="1" id="b">b</p><p data-step data-step-count="2" id="c">c</p>',
    );
    const slide = root.querySelector('.slide') as HTMLElement;
    expect(states(snapshotSlide(slide, 1))).toEqual([
      'current',
      'current',
      'before',
    ]);
    expect(states(snapshotSlide(slide, 2))).toEqual([
      'after',
      'after',
      'current',
    ]);
    expect(states(snapshotSlide(slide, 3))).toEqual([
      'after',
      'after',
      'current',
    ]);
  });
});

describe('expandStepsForPrint', () => {
  test('a slide with S steps becomes S + 1 pages, base state first, then each step', () => {
    const root = page('<p data-step>a</p><p data-step>b</p>');
    expect(expandStepsForPrint(root)).toEqual([3]);
    const pages = Array.from(root.querySelectorAll('.slide'));
    expect(pages).toHaveLength(3);
    expect(pages.map(states)).toEqual([
      ['before', 'before'],
      ['current', 'before'],
      ['after', 'current'],
    ]);
  });

  test('grouped steps are one page, a multi-step element is one page per step', () => {
    const root = page(
      '<p data-step data-step-at="1">a</p><p data-step data-step-at="1">b</p>',
      '<p data-step data-step-count="3">c</p>',
    );
    expect(expandStepsForPrint(root)).toEqual([2, 4]);
    expect(root.querySelectorAll('.slide')).toHaveLength(6);
  });

  test('a slide with no steps stays one page, in place', () => {
    const root = page('<p>plain</p>', '<p data-step>a</p>', '<p>plain too</p>');
    expect(expandStepsForPrint(root)).toEqual([1, 2, 1]);
    const texts = Array.from(root.querySelectorAll('.slide')).map(
      (s) => s.textContent,
    );
    expect(texts).toEqual(['plain', 'a', 'a', 'plain too']);
  });

  test('the first page keeps its ids and later pages drop them, so ids stay unique', () => {
    const root = page('<h2 id="title">T</h2><p data-step id="x">a</p>');
    expandStepsForPrint(root);
    const ids = Array.from(root.querySelectorAll('[id]')).map((e) => e.id);
    expect(ids).toEqual(['s1', 'title', 'x']);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test('adds the hide rule once, so state prints as hidden in a page with no runtime', () => {
    const root = page('<p data-step>a</p>', '<p data-step>b</p>');
    expandStepsForPrint(root);
    const styles = document.querySelectorAll(`#${PRINT_STYLE_ID}`);
    expect(styles).toHaveLength(1);
    expect(styles[0]!.textContent).toBe(STEPS_CSS);
  });

  test('calling it again does not expand the pages it made', () => {
    const root = page('<p data-step>a</p>');
    expandStepsForPrint(root);
    expect(expandStepsForPrint(root)).toEqual([1, 1]);
    expect(root.querySelectorAll('.slide')).toHaveLength(2);
  });

  test('works on the whole document by default', () => {
    page('<p data-step>a</p>');
    expect(expandStepsForPrint()).toEqual([2]);
  });
});
