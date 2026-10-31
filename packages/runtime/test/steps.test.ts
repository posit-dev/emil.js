import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  applyStep,
  clearSteps,
  planSlide,
  stepCount,
  stepLocal,
  stepState,
  warnLegacyFragments,
} from '../src/steps/plan.js';
import { cleanup } from './support.js';

afterEach(cleanup);

/** A slide whose steps are written as `[id, at?, count?]`, plus plain `-` filler. */
function slideOf(
  ...steps: ([string] | [string, number?] | [string, number | undefined, number])[]
): HTMLElement {
  const slide = document.createElement('section');
  slide.innerHTML = steps
    .map(([id, at, count]) => {
      if (id === '-') return '<p>plain</p>';
      const attrs = [
        at == null ? '' : ` data-step-at="${at}"`,
        count == null ? '' : ` data-step-count="${count}"`,
      ].join('');
      return `<p data-step${attrs} id="${id}">${id}</p>`;
    })
    .join('');
  return slide;
}

/** `id:ordinal` for each member in reveal order (`id:ordinal+width` for a multi-step one). */
function plan(slide: HTMLElement): string[] {
  return planSlide(slide).members.map(
    (m) => `${m.el.id}:${m.start}${m.width > 1 ? `+${m.width}` : ''}`,
  );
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

describe('step width (count)', () => {
  test('count=3 occupies three consecutive steps and the next element follows', () => {
    const slide = slideOf(['a', undefined, 3], ['b']);
    expect(plan(slide)).toEqual(['a:1+3', 'b:4']);
    expect(stepCount(slide)).toBe(4);
  });

  test('a multi-step element stays contiguous after compaction', () => {
    const slide = slideOf(['a', 5, 2], ['b']);
    expect(plan(slide)).toEqual(['a:1+2', 'b:3']);
    expect(stepCount(slide)).toBe(3);
  });

  test('a single-step element can share a number inside a multi-step range', () => {
    const slide = slideOf(['a', 1, 3], ['b', 2]);
    expect(plan(slide)).toEqual(['a:1+3', 'b:2']);
    expect(stepCount(slide)).toBe(3);
  });

  test('an invalid count falls back to one step', () => {
    const slide = document.createElement('section');
    slide.innerHTML = '<p data-step data-step-count="0" id="a">a</p>';
    expect(plan(slide)).toEqual(['a:1']);
  });
});

describe('step state (SPEC A44)', () => {
  const member = (start: number, width = 1) =>
    ({ start, width, el: document.createElement('p'), target: null }) as const;

  test('before, current and after for a single step', () => {
    const m = member(2);
    expect(stepState(m, 1)).toBe('before');
    expect(stepState(m, 2)).toBe('current');
    expect(stepState(m, 3)).toBe('after');
  });

  test('current covers the whole range of a multi-step element', () => {
    const m = member(2, 3);
    expect([1, 2, 3, 4, 5].map((s) => stepState(m, s))).toEqual([
      'before',
      'current',
      'current',
      'current',
      'after',
    ]);
  });

  test('local progress is 0 before, 1..width inside, width after', () => {
    const m = member(2, 3);
    expect([1, 2, 3, 4, 5].map((s) => stepLocal(m, s))).toEqual([
      0, 1, 2, 3, 3,
    ]);
  });
});

describe('applying a step level', () => {
  const states = (slide: HTMLElement) =>
    Array.from(slide.querySelectorAll('[data-step]')).map((el) =>
      el.getAttribute('data-emiljs-step-state'),
    );

  test('applyStep stamps before, current and after', () => {
    const slide = slideOf(['a'], ['b'], ['c']);
    applyStep(slide, 2);
    expect(states(slide)).toEqual(['after', 'current', 'before']);
  });

  test('members sharing a number get the same state', () => {
    const slide = slideOf(['a', 1], ['b', 1], ['c']);
    applyStep(slide, 1);
    expect(states(slide)).toEqual(['current', 'current', 'before']);
  });

  test('the slide carries the step and the step count', () => {
    const slide = slideOf(['a'], ['b']);
    applyStep(slide, 1);
    expect(slide.getAttribute('data-emiljs-step')).toBe('1');
    expect(slide.style.getPropertyValue('--emiljs-step')).toBe('1');
    expect(slide.style.getPropertyValue('--emiljs-steps')).toBe('2');
  });

  test('clearSteps removes every stamp and every inline property', () => {
    const slide = slideOf(['a'], ['b']);
    const before = slide.outerHTML;
    applyStep(slide, 1);
    clearSteps(slide);
    expect(slide.outerHTML).toBe(before);
  });

  test('an author style on a step survives a stamp and a clear', () => {
    const slide = document.createElement('section');
    slide.innerHTML = '<p data-step style="color:red" id="a">a</p>';
    applyStep(slide, 0);
    expect(slide.querySelector('#a')!.getAttribute('style')).toContain(
      '--emiljs-step-local',
    );
    expect(slide.querySelector('#a')!.getAttribute('style')).toContain('red');
    clearSteps(slide);
    expect(slide.querySelector('#a')!.getAttribute('style')).toBe('color:red');
  });

  test('a style someone else rewrote in between is not overwritten on clear', () => {
    const slide = document.createElement('section');
    slide.innerHTML = '<p data-step style="color:red" id="a">a</p>';
    applyStep(slide, 0);
    const p = slide.querySelector('#a') as HTMLElement;
    p.style.color = 'blue';
    clearSteps(slide);
    expect(p.style.color).toBe('blue');
    expect(p.style.getPropertyValue('--emiljs-step-local')).toBe('');
  });

  test('re-applying does not forget the original style', () => {
    const slide = document.createElement('section');
    slide.innerHTML = '<p data-step style="color:red" id="a">a</p>';
    applyStep(slide, 0);
    applyStep(slide, 1);
    clearSteps(slide);
    expect(slide.querySelector('#a')!.getAttribute('style')).toBe('color:red');
  });

  test('a for target mirrors its gate and is cleared with it', () => {
    const slide = document.createElement('section');
    slide.innerHTML =
      '<div id="chart"></div><div data-step data-step-for="#chart"></div>';
    applyStep(slide, 0);
    const chart = slide.querySelector('#chart')!;
    expect(chart.getAttribute('data-emiljs-step-target-state')).toBe('before');
    applyStep(slide, 1);
    expect(chart.getAttribute('data-emiljs-step-target-state')).toBe('current');
    clearSteps(slide);
    expect(chart.hasAttribute('data-emiljs-step-target-state')).toBe(false);
  });

  test('a for selector that matches nothing warns only when asked to', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const slide = document.createElement('section');
    slide.innerHTML = '<div data-step data-step-for="#nope"></div>';
    applyStep(slide, 0);
    expect(warn).not.toHaveBeenCalled();
    applyStep(slide, 0, true);
    applyStep(slide, 1, true);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toContain('#nope');
    warn.mockRestore();
  });

  test('an unparseable for selector names nothing instead of throwing', () => {
    const slide = document.createElement('section');
    slide.innerHTML = '<div data-step data-step-for="[bad"></div>';
    expect(() => applyStep(slide, 1)).not.toThrow();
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
