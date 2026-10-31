import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { enhance } from '../src/deck.js';
import type { StepBehavior } from '../src/steps/types.js';
import { addToSlide, cleanup, makeDeck } from './support.js';

/**
 * `ctx.animate` drives one Web Animation per member and element, and chooses
 * its direction from the state. These tests use a stand-in for `Animation`
 * (happy-dom has none) to pin the branching; that a real `reverse()` continues
 * from the live position is checked in a real browser by the showcase e2e.
 */
class FakeAnimation {
  playbackRate = 1;
  currentTime: number | null = 0;
  playState: 'paused' | 'running' | 'finished' = 'paused';
  finished = Promise.resolve(this);
  calls: string[] = [];
  effect = { getComputedTiming: () => ({ endTime: 200 }) };
  pause() {
    this.calls.push('pause');
    this.playState = 'paused';
  }
  play() {
    this.calls.push('play');
    this.playState = 'running';
  }
  reverse() {
    this.calls.push('reverse');
    this.playbackRate = -this.playbackRate;
    this.playState = 'running';
  }
  cancel() {
    this.calls.push('cancel');
  }
}

let made: FakeAnimation[] = [];
const proto = HTMLElement.prototype as unknown as { animate?: unknown };

beforeEach(() => {
  made = [];
  proto.animate = vi.fn(() => {
    const a = new FakeAnimation();
    made.push(a);
    return a;
  });
});

afterEach(() => {
  delete proto.animate;
  vi.restoreAllMocks();
  cleanup();
});

const fade: StepBehavior = {
  match: '#a',
  apply(m, _state, ctx) {
    ctx.animate(m.el, [{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
  },
};

function deck() {
  const root = makeDeck({ count: 2 });
  addToSlide(root, 0, '<p data-step id="a">a</p><p data-step id="b">b</p>');
  const d = enhance(root);
  d.steps.define(fade);
  return d;
}

describe('ctx.animate', () => {
  test('a press forward plays it; a press back reverses the same animation; forward again reverses it again', () => {
    const d = deck();
    // Entering at step 0 is the before-look: nothing to play.
    expect(made).toHaveLength(1);
    expect(made[0]!.currentTime).toBe(0);
    expect(made[0]!.calls).not.toContain('play');
    d.nextStep();
    expect(made[0]!.calls).toContain('play');
    d.nextStep(); // a: current to after, already forward: nothing more to do
    const before = made[0]!.calls.length;
    d.prevStep();
    d.prevStep(); // a back to before
    expect(made[0]!.calls.slice(before)).toEqual(['reverse']);
    d.nextStep();
    expect(made[0]!.calls.at(-1)).toBe('reverse');
    expect(made).toHaveLength(1);
  });

  test('an instant cause jumps to the end for a shown step, and to the start for a hidden one', () => {
    const root = makeDeck({ count: 2 });
    addToSlide(root, 0, '<p data-step id="a">a</p><p data-step id="b">b</p>');
    const d = enhance(root);
    d.nextStep(); // a is showing before the behavior exists
    d.steps.define(fade); // a late define applies instantly
    const forA = made.find((a) => a.currentTime === 200);
    expect(forA).toBeDefined();
    expect(forA!.calls).not.toContain('play');
    expect(forA!.playState).toBe('paused');
    d.go(1);
    d.go(0); // re-entry at step 0: the before-look
    expect(made.at(-1)!.currentTime).toBe(0);
  });

  test('a fresh animation that is told to go back has nothing to reverse', () => {
    const d = deck();
    d.nextStep();
    d.nextStep();
    d.go(1);
    d.go(0);
    expect(made.at(-1)!.calls).not.toContain('reverse');
    expect(made.at(-1)!.currentTime).toBe(0);
  });

  test('leaving the slide cancels its animations', () => {
    const d = deck();
    d.nextStep();
    d.go(1);
    expect(made[0]!.calls).toContain('cancel');
  });

  test('a running animation keeps the deck busy until it finishes', async () => {
    const d = deck();
    const root = document.querySelector('.emiljs')!;
    d.nextStep();
    expect(root.hasAttribute('data-emiljs-steps-busy')).toBe(true);
    await d.steps.idle();
    expect(root.hasAttribute('data-emiljs-steps-busy')).toBe(false);
  });

  test('without Web Animations support it returns null and does not throw', () => {
    delete proto.animate;
    const root = makeDeck({ count: 1 });
    addToSlide(root, 0, '<p data-step id="a">a</p>');
    const d = enhance(root);
    const results: unknown[] = [];
    d.steps.define({
      match: '#a',
      apply(m, _s, ctx) {
        results.push(ctx.animate(m.el, [{ opacity: 0 }, { opacity: 1 }]));
      },
    });
    d.nextStep();
    expect(results).toEqual([null, null]);
  });
});
