import { afterEach, describe, expect, test, vi } from 'vitest';
import { enhance } from '../src/deck.js';
import { addToSlide, cleanup, makeDeck } from './support.js';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  cleanup();
});

/** A stand-in for a media element: records seeks, plays and pauses. */
function fakeVideo(el: Element, duration = 30) {
  const state = { time: 0, paused: true, log: [] as string[] };
  Object.defineProperty(el, 'currentTime', {
    get: () => state.time,
    set: (v: number) => {
      state.time = v;
      state.log.push(`seek:${v}`);
    },
  });
  Object.defineProperty(el, 'duration', { get: () => duration });
  Object.defineProperty(el, 'paused', { get: () => state.paused });
  (el as HTMLVideoElement).play = () => {
    state.paused = false;
    state.log.push('play');
    return Promise.resolve();
  };
  (el as HTMLVideoElement).pause = () => {
    state.paused = true;
    state.log.push('pause');
  };
  return state;
}

const gate = (id: string, target: string, start?: number, end?: number) =>
  `<div data-step data-step-for="#${target}" id="${id}"${
    start == null ? '' : ` data-step-start="${start}"`
  }${end == null ? '' : ` data-step-end="${end}"`}></div>`;

/** A deck with one video and the given gates on slide 1, and a second slide. */
function setup(...gates: string[]) {
  const root = makeDeck({ count: 2 });
  addToSlide(root, 0, `<video id="v"></video>${gates.join('')}`);
  const video = fakeVideo(root.querySelector('#v')!);
  const deck = enhance(root);
  return { root, deck, video };
}

describe('video clips', () => {
  test('a forward press seeks to the clip start, plays, and pauses at the clip end', () => {
    vi.useFakeTimers();
    const { deck, video } = setup(gate('g', 'v', 2, 5));
    expect(video.paused).toBe(true);
    expect(video.time).toBe(0);
    deck.nextStep();
    expect(video.time).toBe(2);
    expect(video.paused).toBe(false);
    vi.advanceTimersByTime(2900);
    expect(video.paused).toBe(false);
    vi.advanceTimersByTime(200);
    expect(video.paused).toBe(true);
  });

  test('a clip with no end plays on and sets no stop timer', () => {
    vi.useFakeTimers();
    const { deck, video } = setup(gate('g', 'v', 4));
    deck.nextStep();
    expect(video.time).toBe(4);
    vi.advanceTimersByTime(60_000);
    expect(video.paused).toBe(false);
  });

  test('stepping back mid-clip cancels the stop timer, pauses and rewinds', () => {
    vi.useFakeTimers();
    const { deck, video } = setup(gate('g', 'v', 2, 5));
    deck.nextStep();
    vi.advanceTimersByTime(1000);
    deck.prevStep();
    expect(video.paused).toBe(true);
    expect(video.time).toBe(0);
    video.log.length = 0;
    vi.advanceTimersByTime(10_000);
    expect(video.log).toEqual([]);
  });

  test('several clips of one video: the latest revealed gate decides, forward and back', () => {
    const { deck, video } = setup(gate('g', 'v', 2, 5), gate('h', 'v', 8, 9));
    deck.nextStep();
    expect([video.time, video.paused]).toEqual([2, false]);
    deck.nextStep();
    expect([video.time, video.paused]).toEqual([8, false]);
    // Back: h is hidden again, g is current again. Going back never plays.
    deck.prevStep();
    expect([video.time, video.paused]).toEqual([2, true]);
    deck.prevStep();
    expect([video.time, video.paused]).toEqual([0, true]);
  });

  test('a clip whose step has gone by shows its last frame when the slide is entered', () => {
    history.replaceState(null, '', '/#s1/2');
    const root = makeDeck({ count: 2 });
    addToSlide(
      root,
      0,
      `<video id="v"></video>${gate('g', 'v', 2, 5)}<p data-step>next</p>`,
    );
    const video = fakeVideo(root.querySelector('#v')!);
    enhance(root, { hash: true });
    expect(video.time).toBe(5);
    expect(video.paused).toBe(true);
    history.replaceState(null, '', '/');
  });

  test('a clip with no end shows the last frame of the whole video once its step has gone by', () => {
    history.replaceState(null, '', '/#s1/2');
    const root = makeDeck({ count: 2 });
    addToSlide(
      root,
      0,
      `<video id="v"></video>${gate('g', 'v', 2)}<p data-step>next</p>`,
    );
    const video = fakeVideo(root.querySelector('#v')!, 42);
    enhance(root, { hash: true });
    expect(video.time).toBe(42);
    history.replaceState(null, '', '/');
  });

  test('a jump or a link lands on the clip’s start, paused: only a forward press plays', () => {
    history.replaceState(null, '', '/#s1/1');
    const root = makeDeck({ count: 2 });
    addToSlide(root, 0, `<video id="v"></video>${gate('g', 'v', 3, 6)}`);
    const video = fakeVideo(root.querySelector('#v')!);
    enhance(root, { hash: true });
    expect(video.time).toBe(3);
    expect(video.paused).toBe(true);
    expect(video.log).not.toContain('play');
    history.replaceState(null, '', '/');
  });

  test('under reduced motion nothing starts by itself', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('reduce'),
    }));
    const { deck, video } = setup(gate('g', 'v', 2, 5));
    deck.nextStep();
    expect(video.time).toBe(2);
    expect(video.paused).toBe(true);
    expect(video.log).not.toContain('play');
  });

  test('a press that touches another video leaves a playing clip alone, with its stop timer intact', () => {
    vi.useFakeTimers();
    const root = makeDeck({ count: 2 });
    addToSlide(
      root,
      0,
      `<video id="a"></video><video id="b"></video>${gate('ga', 'a', 0, 10)}${gate('gb', 'b', 0, 3)}`,
    );
    const a = fakeVideo(root.querySelector('#a')!);
    const b = fakeVideo(root.querySelector('#b')!);
    const deck = enhance(root);
    deck.nextStep(); // a plays 0 to 10
    vi.advanceTimersByTime(2000);
    a.time = 2; // the video has advanced
    a.log.length = 0;
    deck.nextStep(); // b plays 0 to 3; a is not touched
    expect(a.paused).toBe(false);
    expect(a.log).toEqual([]);
    expect(b.paused).toBe(false);
    vi.advanceTimersByTime(3100);
    expect(b.paused).toBe(true);
    // a was re-armed for what was left of its clip (about 8 s from time 2).
    vi.advanceTimersByTime(4000);
    expect(a.paused).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(a.paused).toBe(true);
  });

  test('leaving the slide pauses the video', () => {
    const { deck, video } = setup(gate('g', 'v', 2, 5));
    deck.nextStep();
    expect(video.paused).toBe(false);
    deck.go(1);
    expect(video.paused).toBe(true);
  });

  test('destroying the deck pauses it and cancels the timer', () => {
    vi.useFakeTimers();
    const { deck, video } = setup(gate('g', 'v', 2, 5));
    deck.nextStep();
    deck.destroy();
    expect(video.paused).toBe(true);
    video.log.length = 0;
    vi.advanceTimersByTime(10_000);
    expect(video.log).toEqual([]);
  });

  test('a gate whose target is not a video is ignored, and bad clip times fall back', () => {
    const root = makeDeck({ count: 1 });
    addToSlide(
      root,
      0,
      `<div id="d"></div>${gate('g', 'd', 1, 2)}<video id="v"></video>${gate('h', 'v', -5, 0)}`,
    );
    const video = fakeVideo(root.querySelector('#v')!);
    const deck = enhance(root);
    expect(() => {
      deck.nextStep();
      deck.nextStep();
    }).not.toThrow();
    // -5 is not a time (start falls back to 0), and an end not after the start is ignored.
    expect(video.time).toBe(0);
    expect(video.paused).toBe(false);
  });

  test('a refused autoplay is swallowed', async () => {
    const root = makeDeck({ count: 1 });
    addToSlide(root, 0, `<video id="v"></video>${gate('g', 'v', 1, 2)}`);
    const video = root.querySelector('#v') as HTMLVideoElement;
    fakeVideo(video);
    video.play = () => Promise.reject(new Error('NotAllowedError'));
    const deck = enhance(root);
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    deck.nextStep();
    await new Promise((r) => setTimeout(r, 0));
    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });
});
