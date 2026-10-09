import { describe, expect, test } from 'vitest';
import {
  go,
  goToStep,
  next,
  nextStep,
  prev,
  prevStep,
  INITIAL_NAV,
  type NavConfig,
} from '../src/nav.js';

/** A config with `steps` fragments on every slide. */
const cfg = (total: number, steps = 0, loop = false): NavConfig => ({
  total,
  loop,
  stepsAt: () => steps,
});

describe('nav state machine (DOM-free)', () => {
  test('go clamps without loop and is a no-op (same identity) when unchanged', () => {
    const c = cfg(3);
    expect(go(INITIAL_NAV, c, 5)).toEqual({ index: 2, step: 0 });
    expect(go(INITIAL_NAV, c, -1)).toBe(INITIAL_NAV); // clamped to 0 == current
  });

  test('go resets the step when the slide changes', () => {
    const c = cfg(3, 2);
    const at = { index: 0, step: 2 };
    expect(go(at, c, 1)).toEqual({ index: 1, step: 0 });
  });

  test('next/prev clamp at the ends without loop', () => {
    const c = cfg(3);
    expect(next({ index: 2, step: 0 }, c)).toEqual({ index: 2, step: 0 });
    expect(prev(INITIAL_NAV, c)).toBe(INITIAL_NAV);
    expect(next(INITIAL_NAV, c)).toEqual({ index: 1, step: 0 });
  });

  test('next/prev pass over skipped (hidden) slides but go still lands on them', () => {
    const c: NavConfig = { ...cfg(5), skip: (i) => i === 1 || i === 2 };
    expect(next(INITIAL_NAV, c)).toEqual({ index: 3, step: 0 });
    expect(prev({ index: 3, step: 0 }, c)).toEqual({ index: 0, step: 0 });
    expect(go(INITIAL_NAV, c, 1)).toEqual({ index: 1, step: 0 });
  });

  test('next/prev stay put when every slide in that direction is skipped', () => {
    const c: NavConfig = { ...cfg(3), skip: (i) => i > 0 };
    expect(next(INITIAL_NAV, c)).toBe(INITIAL_NAV);
    const looping: NavConfig = { ...cfg(3, 0, true), skip: (i) => i > 0 };
    expect(next(INITIAL_NAV, looping)).toBe(INITIAL_NAV);
  });

  test('loop wraps at both edges', () => {
    const c = cfg(3, 0, true);
    expect(prev(INITIAL_NAV, c)).toEqual({ index: 2, step: 0 });
    expect(next({ index: 2, step: 0 }, c)).toEqual({ index: 0, step: 0 });
  });

  test('nextStep reveals fragments then advances the slide', () => {
    const c = cfg(2, 2);
    let s = INITIAL_NAV;
    s = nextStep(s, c);
    expect(s).toEqual({ index: 0, step: 1 });
    s = nextStep(s, c);
    expect(s).toEqual({ index: 0, step: 2 });
    s = nextStep(s, c); // past last fragment -> next slide
    expect(s).toEqual({ index: 1, step: 0 });
  });

  test('prevStep hides fragments, then retreats revealing the prior slide fully', () => {
    const c = cfg(2, 2);
    expect(prevStep({ index: 0, step: 2 }, c)).toEqual({ index: 0, step: 1 });
    // stepping back off slide 1 lands on slide 0 with all fragments revealed
    expect(prevStep({ index: 1, step: 0 }, c)).toEqual({ index: 0, step: 2 });
  });

  test('prevStep is a no-op at the very start without loop', () => {
    const c = cfg(3, 2);
    expect(prevStep(INITIAL_NAV, c)).toBe(INITIAL_NAV);
  });

  test('goToStep jumps directly to an (index, step) pair', () => {
    const c = cfg(3, 2);
    expect(goToStep(INITIAL_NAV, c, 1, 1)).toEqual({ index: 1, step: 1 });
  });

  test("goToStep clamps the step to the target slide's range", () => {
    const c = cfg(3, 2);
    expect(goToStep(INITIAL_NAV, c, 1, 5)).toEqual({ index: 1, step: 2 });
    expect(goToStep(INITIAL_NAV, c, 1, -1)).toEqual({ index: 1, step: 0 });
  });

  test('goToStep clamps the index like go', () => {
    const c = cfg(3, 2);
    expect(goToStep(INITIAL_NAV, c, 9, 1)).toEqual({ index: 2, step: 1 });
  });

  test('goToStep is a no-op (same identity) when nothing changes', () => {
    const c = cfg(3, 2);
    const at = { index: 1, step: 1 };
    expect(goToStep(at, c, 1, 1)).toBe(at);
  });
});
