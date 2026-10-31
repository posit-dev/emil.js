import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  applyStep,
  planSlide,
  revealAllSteps,
  stepCount,
  warnLegacyFragments,
} from '../src/steps/plan.js';
import { cleanup } from './support.js';

afterEach(cleanup);

/** A slide whose steps are written as `[id, at?]`, plus plain `-` filler. */
function slideOf(...steps: ([string] | [string, number])[]): HTMLElement {
  const slide = document.createElement('section');
  slide.innerHTML = steps
    .map(([id, at]) =>
      id === '-'
        ? '<p>plain</p>'
        : `<p data-step${at == null ? '' : ` data-step-at="${at}"`} id="${id}">${id}</p>`,
    )
    .join('');
  return slide;
}

/** `id:ordinal` for each member in reveal order. */
function plan(slide: HTMLElement): string[] {
  return planSlide(slide).members.map((m) => `${m.el.id}:${m.start}`);
}

describe('step numbering (SPEC A8)', () => {
  test('unindexed steps number in document order', () => {
    const slide = slideOf(['a'], ['b'], ['c']);
    expect(plan(slide)).toEqual(['a:1', 'b:2', 'c:3']);
    expect(stepCount(slide)).toBe(3);
  });

  test('an explicit at pins its number and the next unindexed step follows it', () => {
    const slide = slideOf(['a'], ['b', 2], ['c']);
    expect(plan(slide)).toEqual(['a:1', 'b:2', 'c:3']);
    expect(stepCount(slide)).toBe(3);
  });

  test('numbers are compacted, so a leading at=2 is the first press', () => {
    const slide = slideOf(['a', 2], ['b']);
    expect(plan(slide)).toEqual(['a:1', 'b:2']);
    expect(stepCount(slide)).toBe(2);
  });

  test('a lone at=5 is one press, not five', () => {
    const slide = slideOf(['a', 5]);
    expect(plan(slide)).toEqual(['a:1']);
    expect(stepCount(slide)).toBe(1);
  });

  test('elements sharing a number are one step', () => {
    const slide = slideOf(['a', 1], ['b', 1], ['c']);
    expect(plan(slide)).toEqual(['a:1', 'b:1', 'c:2']);
    expect(stepCount(slide)).toBe(2);
  });

  test('a lower at later in the document reveals earlier, with document order breaking ties', () => {
    const slide = slideOf(['a'], ['b'], ['c', 1]);
    expect(plan(slide)).toEqual(['a:1', 'c:1', 'b:2']);
  });

  test('the showcase slide: a plain item, an unindexed step, then at=2', () => {
    const slide = slideOf(['-'], ['a'], ['b', 2]);
    expect(plan(slide)).toEqual(['a:1', 'b:2']);
    expect(stepCount(slide)).toBe(2);
  });

  test('a slide with no steps has none', () => {
    const slide = slideOf(['-']);
    expect(planSlide(slide)).toEqual({ members: [], steps: 0 });
  });

  test('an invalid at is ignored rather than throwing at runtime', () => {
    const slide = document.createElement('section');
    slide.innerHTML = '<p data-step data-step-at="abc" id="a">a</p>';
    expect(plan(slide)).toEqual(['a:1']);
  });

  test('never writes the computed numbers back to author attributes', () => {
    const slide = slideOf(['a'], ['b', 4]);
    const before = slide.innerHTML;
    planSlide(slide);
    expect(slide.innerHTML).toBe(before);
  });
});

describe('applying a step level', () => {
  test('applyStep hides members that start after the step', () => {
    const slide = slideOf(['a'], ['b']);
    applyStep(slide, 1);
    const [a, b] = Array.from(slide.querySelectorAll('[data-step]'));
    expect(a!.hasAttribute('data-emiljs-step-hidden')).toBe(false);
    expect(b!.hasAttribute('data-emiljs-step-hidden')).toBe(true);
  });

  test('members sharing a number appear together', () => {
    const slide = slideOf(['a', 1], ['b', 1], ['c']);
    applyStep(slide, 1);
    const hidden = Array.from(
      slide.querySelectorAll('[data-emiljs-step-hidden]'),
    ).map((el) => el.id);
    expect(hidden).toEqual(['c']);
  });

  test('step 0 hides everything and revealAllSteps undoes it', () => {
    const slide = slideOf(['a'], ['b']);
    applyStep(slide, 0);
    expect(slide.querySelectorAll('[data-emiljs-step-hidden]')).toHaveLength(2);
    revealAllSteps(slide);
    expect(slide.querySelectorAll('[data-emiljs-step-hidden]')).toHaveLength(0);
  });
});

describe('legacy fragment warning', () => {
  test('warns when a raw data-fragment is present', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const root = document.createElement('div');
    root.innerHTML = '<p data-fragment>old</p>';
    warnLegacyFragments(root);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toContain('data-step');
    warn.mockRestore();
  });

  test('is silent for a deck that only uses steps', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const root = document.createElement('div');
    root.innerHTML = '<p data-step>new</p>';
    warnLegacyFragments(root);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
