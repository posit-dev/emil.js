import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { normalize } from '@emiljs/contract/normalizer';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { enhance } from '../src/deck.js';
import { RUNTIME_CSS } from '../src/style.js';
import { cleanup, makeDeck, press } from './support.js';

afterEach(cleanup);

const baseCss = readFileSync(
  join(import.meta.dirname, '../../core/src/base.css'),
  'utf8',
);

const current = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('section.slide')).findIndex((s) =>
    s.hasAttribute('data-emiljs-current'),
  );

describe('enhance / destroy (non-load-bearing)', () => {
  test('destroy restores the static artifact byte-for-byte', () => {
    const root = makeDeck({ count: 3, steps: { 0: 2 } });
    const before = normalize(root.outerHTML);

    const deck = enhance(root);
    deck.destroy();

    expect(normalize(root.outerHTML)).toBe(before);
    expect(document.getElementById('emiljs-runtime-style')).toBeNull();
  });

  test('enhance flips to deck mode and shows only the current slide', () => {
    const root = makeDeck({ count: 3 });
    enhance(root);
    expect(root.getAttribute('data-mode')).toBe('deck');
    expect(current(root)).toBe(0);
  });
});

// Regression (issue #75, SPEC A22): a theme's own `display` on the shown
// slide must compute identically in scroll mode and deck mode. Reproduces
// the issue's own repro: a `[data-variant~="x"] { display: grid !important }`
// theme rule, which the old runtime CSS's `display: block !important` on
// `[data-emiljs-current]` (same or higher specificity, injected later in
// the cascade) silently defeated once the runtime loaded.
describe('deck mode never overrides a theme display (issue #75)', () => {
  const style = document.createElement('style');
  style.textContent = `${baseCss}\n.slide[data-variant~='x'] { display: grid !important; }`;

  test('the current slide keeps the theme display in both scroll and deck mode', () => {
    document.head.appendChild(style);
    const root = makeDeck({ count: 2 });
    root.className = 'emiljs';
    const themedSlide = root.querySelectorAll('section.slide')[0]!;
    themedSlide.setAttribute('data-variant', 'x');

    expect(getComputedStyle(themedSlide).display).toBe('grid'); // scroll mode

    enhance(root);
    expect(getComputedStyle(themedSlide).display).toBe('grid'); // deck mode, current

    style.remove();
  });

  test('a non-current slide is still forced hidden regardless of its own display', () => {
    document.head.appendChild(style);
    const root = makeDeck({ count: 2 });
    root.className = 'emiljs';
    const themedSlide = root.querySelectorAll('section.slide')[1]!;
    themedSlide.setAttribute('data-variant', 'x');

    enhance(root); // slide 1 (themed) is not the current (index 0) slide
    expect(getComputedStyle(themedSlide).display).toBe('none');

    style.remove();
  });
});

describe('navigation', () => {
  test('next/prev move the index and clamp at the ends', () => {
    const root = makeDeck({ count: 3 });
    const deck = enhance(root);
    deck.prev();
    expect(deck.index).toBe(0); // clamped
    deck.next();
    expect(deck.index).toBe(1);
    expect(current(root)).toBe(1);
    deck.go(2);
    deck.next();
    expect(deck.index).toBe(2); // clamped at last
  });

  test('loop wraps at the edges', () => {
    const root = makeDeck({ count: 3 });
    const deck = enhance(root, { loop: true });
    deck.prev();
    expect(deck.index).toBe(2);
    deck.next();
    expect(deck.index).toBe(0);
  });

  test('keyboard drives navigation (event.key)', () => {
    const root = makeDeck({ count: 3 });
    const deck = enhance(root);
    press(root, 'ArrowDown');
    expect(deck.index).toBe(1);
    press(root, 'End');
    expect(deck.index).toBe(2);
    press(root, 'Home');
    expect(deck.index).toBe(0);
  });

  test('announces the current slide in the live region', () => {
    const root = makeDeck({ count: 4 });
    const deck = enhance(root);
    const live = root.querySelector('.emiljs-live')!;
    expect(live.textContent).toBe('Slide 1 of 4');
    deck.next();
    expect(live.textContent).toBe('Slide 2 of 4');
  });
});

describe('steps', () => {
  test('start hidden, step reveals, then advance to next slide', () => {
    const root = makeDeck({ count: 2, steps: { 0: 2 } });
    const deck = enhance(root);
    const steps = root
      .querySelectorAll('section.slide')[0]!
      .querySelectorAll('[data-step]');

    const hidden = () =>
      Array.from(steps).filter(
        (f) => f.getAttribute('data-emiljs-step-state') === 'before',
      ).length;

    expect(hidden()).toBe(2); // all hidden on enter
    deck.nextStep();
    expect(hidden()).toBe(1);
    deck.nextStep();
    expect(hidden()).toBe(0);
    deck.nextStep(); // past last step -> next slide
    expect(deck.index).toBe(1);
  });

  test('elements sharing a step number are one press', () => {
    const root = makeDeck({ count: 2 });
    root
      .querySelector('section.slide')!
      .insertAdjacentHTML(
        'beforeend',
        '<p data-step data-step-at="1">a</p><p data-step data-step-at="1">b</p><p data-step>c</p>',
      );
    const deck = enhance(root);
    const hidden = () =>
      root.querySelectorAll('[data-emiljs-step-state="before"]').length;
    expect(hidden()).toBe(3);
    deck.nextStep();
    expect(hidden()).toBe(1); // a and b together
    deck.nextStep();
    expect(hidden()).toBe(0);
    deck.nextStep();
    expect(deck.index).toBe(1);
  });

  test('steps are fully visible again after destroy', () => {
    const root = makeDeck({ count: 1, steps: { 0: 3 } });
    const deck = enhance(root);
    deck.destroy();
    expect(root.querySelectorAll('[data-emiljs-step-state]')).toHaveLength(0);
  });

  test('the slide carries the deck step and each step its state, and only the current slide is stamped', () => {
    const root = makeDeck({ count: 2, steps: { 0: 2, 1: 1 } });
    const deck = enhance(root);
    const [first, second] = Array.from(root.querySelectorAll('section.slide'));
    expect(first!.getAttribute('data-emiljs-step')).toBe('0');
    expect(second!.hasAttribute('data-emiljs-step')).toBe(false);
    expect(second!.querySelector('[data-emiljs-step-state]')).toBeNull();

    deck.nextStep();
    expect(first!.getAttribute('data-emiljs-step')).toBe('1');
    expect(
      Array.from(first!.querySelectorAll('[data-step]')).map((el) =>
        el.getAttribute('data-emiljs-step-state'),
      ),
    ).toEqual(['current', 'before']);

    deck.nextStep();
    deck.nextStep(); // onto slide 2
    expect(first!.hasAttribute('data-emiljs-step')).toBe(false);
    expect(first!.querySelector('[data-emiljs-step-state]')).toBeNull();
    expect(second!.getAttribute('data-emiljs-step')).toBe('0');
  });

  test('a multi-step element is current for its whole range, then after', () => {
    const root = makeDeck({ count: 1 });
    root
      .querySelector('section.slide')!
      .insertAdjacentHTML(
        'beforeend',
        '<p data-step data-step-count="3" id="code">code</p><p data-step id="after">next</p>',
      );
    const deck = enhance(root);
    const states = () =>
      ['code', 'after'].map((id) =>
        root.querySelector(`#${id}`)!.getAttribute('data-emiljs-step-state'),
      );
    const local = () =>
      (root.querySelector('#code') as HTMLElement).style.getPropertyValue(
        '--emiljs-step-local',
      );
    expect(states()).toEqual(['before', 'before']);
    for (const expected of [
      ['current', 'before', '1'],
      ['current', 'before', '2'],
      ['current', 'before', '3'],
      ['after', 'current', '3'],
    ] as const) {
      deck.nextStep();
      expect([...states(), local()]).toEqual([
        expected[0],
        expected[1],
        expected[2],
      ]);
    }
  });

  test('the slide exposes --emiljs-step and --emiljs-steps for CSS', () => {
    const root = makeDeck({ count: 1, steps: { 0: 3 } });
    const deck = enhance(root);
    const slide = root.querySelector('section.slide') as HTMLElement;
    deck.nextStep();
    deck.nextStep();
    expect(slide.style.getPropertyValue('--emiljs-step')).toBe('2');
    expect(slide.style.getPropertyValue('--emiljs-steps')).toBe('3');
  });

  test('a for target mirrors its gate and an unresolved target warns once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const root = makeDeck({ count: 1 });
    root
      .querySelector('section.slide')!
      .insertAdjacentHTML(
        'beforeend',
        '<div id="chart">chart</div><div data-step data-step-for="#chart"></div><div data-step data-step-for="#missing"></div>',
      );
    const deck = enhance(root);
    const chart = root.querySelector('#chart')!;
    expect(chart.getAttribute('data-emiljs-step-target-state')).toBe('before');
    deck.nextStep();
    expect(chart.getAttribute('data-emiljs-step-target-state')).toBe('current');
    deck.nextStep();
    expect(chart.getAttribute('data-emiljs-step-target-state')).toBe('after');
    expect(
      warn.mock.calls.filter((c) => String(c[0]).includes('#missing')),
    ).toHaveLength(1);
    deck.destroy();
    expect(root.querySelector('[data-emiljs-step-target-state]')).toBeNull();
    warn.mockRestore();
  });

  test('destroy restores an author style attribute exactly', () => {
    const root = makeDeck({ count: 1 });
    const slide = root.querySelector('section.slide') as HTMLElement;
    slide.setAttribute('style', '--slide-bg: url(a.png)');
    slide.insertAdjacentHTML(
      'beforeend',
      '<p data-step style="color:red" id="p">x</p>',
    );
    const deck = enhance(root);
    deck.nextStep();
    deck.destroy();
    expect(slide.getAttribute('style')).toBe('--slide-bg: url(a.png)');
    expect(root.querySelector('#p')!.getAttribute('style')).toBe('color:red');
  });

  test('the hide rule is layered, with no !important', () => {
    expect(RUNTIME_CSS).toContain('@layer emiljs.steps');
    expect(RUNTIME_CSS).not.toContain('!important');
    expect(RUNTIME_CSS).toContain(':not([data-step-reveal="none"])');
  });
});

describe('media horizon', () => {
  test('only activates media within the horizon', () => {
    const root = makeDeck({
      count: 5,
      media: { 0: 1, 1: 1, 2: 1, 3: 1, 4: 1 },
    });
    const deck = enhance(root, { mediaDistance: 1 });
    const activated = (slideIdx: number) =>
      root
        .querySelectorAll('section.slide')
        [slideIdx]!.querySelector('img')!
        .hasAttribute('src');

    expect(activated(0)).toBe(true);
    expect(activated(1)).toBe(true);
    expect(activated(2)).toBe(false); // outside horizon
    expect(activated(4)).toBe(false);

    deck.go(4);
    expect(activated(3)).toBe(true);
    expect(activated(4)).toBe(true);
  });
});

describe('hash option keeps the slide position in the URL', () => {
  afterEach(() => history.replaceState(null, '', '/'));

  test('is off by default: the URL is never touched', () => {
    const deck = enhance(makeDeck({ count: 3 }));
    deck.go(2);
    expect(location.hash).toBe('');
  });

  test('starts on the slide the hash names', () => {
    history.replaceState(null, '', '/#s3');
    const root = makeDeck({ count: 4 });
    enhance(root, { hash: true });
    expect(current(root)).toBe(2);
  });

  test('ignores a hash that names no slide', () => {
    history.replaceState(null, '', '/#nope');
    const root = makeDeck({ count: 4 });
    enhance(root, { hash: true });
    expect(current(root)).toBe(0);
    history.replaceState(null, '', '/#%E0%A4%A');
    const again = makeDeck({ count: 4 });
    enhance(again, { hash: true });
    expect(current(again)).toBe(0);
  });

  test('writes the hash on slide change without adding history entries', () => {
    const before = history.length;
    const deck = enhance(makeDeck({ count: 4 }), { hash: true });
    expect(location.hash).toBe('');
    deck.go(2);
    expect(location.hash).toBe('#s3');
    deck.next();
    expect(location.hash).toBe('#s4');
    expect(history.length).toBe(before);
  });

  test('follows hashchange', () => {
    const root = makeDeck({ count: 4 });
    enhance(root, { hash: true });
    history.replaceState(null, '', '/#s2');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(current(root)).toBe(1);
  });

  describe('with a step', () => {
    /** Slide 2 has three steps, so `#s2/2` is a real place. */
    const deckWithSteps = () => makeDeck({ count: 3, steps: { 1: 3 } });
    const stepOf = (root: HTMLElement, slide: number) =>
      root
        .querySelectorAll('section.slide')
        [slide]!.getAttribute('data-emiljs-step');

    test('a link with a step opens at that step', () => {
      history.replaceState(null, '', '/#s2/2');
      const root = deckWithSteps();
      enhance(root, { hash: true });
      expect(current(root)).toBe(1);
      expect(stepOf(root, 1)).toBe('2');
    });

    test('a step past the last is clamped, and a bare slide id still means step 0', () => {
      history.replaceState(null, '', '/#s2/99');
      const root = deckWithSteps();
      enhance(root, { hash: true });
      expect(stepOf(root, 1)).toBe('3');
      history.replaceState(null, '', '/#s2');
      const bare = deckWithSteps();
      enhance(bare, { hash: true });
      expect(stepOf(bare, 1)).toBe('0');
    });

    test('a slide id that contains a slash still works, with and without a step', () => {
      history.replaceState(null, '', '/#a/b');
      const root = deckWithSteps();
      root.querySelectorAll('section.slide')[1]!.id = 'a/b';
      enhance(root, { hash: true });
      expect(current(root)).toBe(1);
      expect(stepOf(root, 1)).toBe('0');
      history.replaceState(null, '', '/#a/b/2');
      const again = deckWithSteps();
      again.querySelectorAll('section.slide')[1]!.id = 'a/b';
      enhance(again, { hash: true });
      expect(stepOf(again, 1)).toBe('2');
    });

    test('a step that names no slide is ignored', () => {
      history.replaceState(null, '', '/#nope/2');
      const root = deckWithSteps();
      enhance(root, { hash: true });
      expect(current(root)).toBe(0);
    });

    test('writes the step on every press and drops it at step 0, without history entries', () => {
      const before = history.length;
      const deck = enhance(deckWithSteps(), { hash: true });
      deck.go(1);
      expect(location.hash).toBe('#s2');
      deck.nextStep();
      expect(location.hash).toBe('#s2/1');
      deck.nextStep();
      expect(location.hash).toBe('#s2/2');
      deck.prevStep();
      deck.prevStep();
      expect(location.hash).toBe('#s2');
      expect(history.length).toBe(before);
    });

    test('a load never writes the hash, so a first visit gains no #s1', () => {
      enhance(deckWithSteps(), { hash: true });
      expect(location.hash).toBe('');
    });

    test('follows hashchange to a step, as a jump', () => {
      const root = deckWithSteps();
      const deck = enhance(root, { hash: true });
      const causes: string[] = [];
      deck.on('slidechange', (p) => causes.push(`${p.cause}`));
      deck.on('stepchange', (p) => causes.push(`${p.cause}`));
      history.replaceState(null, '', '/#s2/3');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      expect(current(root)).toBe(1);
      expect(stepOf(root, 1)).toBe('3');
      history.replaceState(null, '', '/#s2/1');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      expect(stepOf(root, 1)).toBe('1');
      expect(causes).toEqual(['jump', 'jump']);
    });

    test('a link lands without animating anything', () => {
      history.replaceState(null, '', '/#s2/2');
      const root = deckWithSteps();
      const deck = enhance(root, { hash: true });
      const seen: boolean[] = [];
      deck.steps.define({
        match: '[data-step]',
        apply(_m, _state, ctx) {
          seen.push(ctx.instant);
        },
      });
      expect(seen.length).toBeGreaterThan(0);
      expect(seen.every(Boolean)).toBe(true);
    });
  });

  test('destroy stops listening and restores the original hash', () => {
    history.replaceState(null, '', '/#s2');
    const root = makeDeck({ count: 4 });
    const deck = enhance(root, { hash: true });
    deck.go(3);
    expect(location.hash).toBe('#s4');
    deck.destroy();
    expect(location.hash).toBe('#s2');
    history.replaceState(null, '', '/#s3');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(current(root)).toBe(0);
  });
});
