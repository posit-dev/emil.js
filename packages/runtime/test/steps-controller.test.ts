import { afterEach, describe, expect, test, vi } from 'vitest';
import { enhance } from '../src/deck.js';
import { StepController } from '../src/steps/controller.js';
import type {
  StepBehavior,
  StepContext,
  StepChange,
} from '../src/steps/types.js';
import type { DeckEventPayload } from '../src/types.js';
import { addToSlide, cleanup, makeDeck } from './support.js';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  cleanup();
});

/** A deck whose first slide holds `a`, `b` (sharing step 1) and `c` (step 2), then a second slide. */
function abcDeck() {
  const root = makeDeck({ count: 2 });
  addToSlide(
    root,
    0,
    '<p data-step data-step-at="1" id="a">a</p><p data-step data-step-at="1" id="b">b</p><p data-step id="c">c</p>',
  );
  return root;
}

/** A behavior that logs `id:state:local` (with `:i` when instant) for every apply. */
function logger(match = '[data-step]') {
  const log: string[] = [];
  const behavior: StepBehavior = {
    match,
    apply(m, state, ctx) {
      log.push(`${m.el.id}:${state}:${ctx.local}${ctx.instant ? ':i' : ''}`);
    },
  };
  return { behavior, log };
}

describe('apply', () => {
  test('is called once per member on entering the slide, instantly', () => {
    const root = abcDeck();
    const deck = enhance(root);
    const { behavior, log } = logger();
    deck.steps.define(behavior);
    expect(log).toEqual(['a:before:0:i', 'b:before:0:i', 'c:before:0:i']);
  });

  test('is called with the absolute state, only for members that changed, in reveal order going forward', () => {
    const deck = enhance(abcDeck());
    const { behavior, log } = logger();
    deck.steps.define(behavior);
    log.length = 0;
    deck.nextStep();
    expect(log).toEqual(['a:current:1', 'b:current:1']);
    log.length = 0;
    deck.nextStep();
    expect(log).toEqual(['a:after:1', 'b:after:1', 'c:current:1']);
  });

  test('goes in reverse member order on the way back', () => {
    const deck = enhance(abcDeck());
    const { behavior, log } = logger();
    deck.steps.define(behavior);
    deck.nextStep();
    deck.nextStep();
    log.length = 0;
    deck.prevStep();
    expect(log).toEqual(['c:before:0', 'b:current:1', 'a:current:1']);
  });

  test('is called for each step of a multi-step element, because its local progress changes', () => {
    const root = makeDeck({ count: 1 });
    addToSlide(root, 0, '<p data-step data-step-count="3" id="code">x</p>');
    const deck = enhance(root);
    const { behavior, log } = logger();
    deck.steps.define(behavior);
    log.length = 0;
    deck.nextStep();
    deck.nextStep();
    deck.nextStep();
    expect(log).toEqual([
      'code:current:1',
      'code:current:2',
      'code:current:3',
    ]);
  });

  test('a throwing behavior is reported and does not stop navigation or the others', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const deck = enhance(abcDeck());
    deck.steps.define({
      match: '[data-step]',
      apply() {
        throw new Error('boom');
      },
    });
    const { behavior, log } = logger();
    deck.steps.define(behavior);
    log.length = 0;
    deck.nextStep();
    expect(log).toEqual(['a:current:1', 'b:current:1']);
    expect(error).toHaveBeenCalled();
    expect(deck.index).toBe(0);
  });

  test('a behavior only sees the elements its selector matches', () => {
    const deck = enhance(abcDeck());
    const { behavior, log } = logger('#b');
    deck.steps.define(behavior);
    expect(log).toEqual(['b:before:0:i']);
  });

  test('a selector that does not parse matches nothing', () => {
    const deck = enhance(abcDeck());
    const { behavior, log } = logger('[bad');
    deck.steps.define(behavior);
    expect(log).toEqual([]);
  });
});

describe('cause, direction and instant', () => {
  function causes() {
    const seen: string[] = [];
    const behavior: StepBehavior = {
      match: '#a',
      apply(_m, _s, ctx) {
        seen.push(`${ctx.cause}/${ctx.direction}/${ctx.instant}`);
      },
    };
    return { seen, behavior };
  }

  test('a press is a step and animates; a jump, an entry and a load do not', () => {
    const root = abcDeck();
    const deck = enhance(root);
    const { seen, behavior } = causes();
    deck.steps.define(behavior);
    expect(seen).toEqual(['enter/none/true']);
    seen.length = 0;
    deck.nextStep();
    expect(seen).toEqual(['step/forward/false']);
    seen.length = 0;
    deck.nextStep();
    deck.nextStep(); // onto slide 2
    deck.go(0); // jump back: a fresh entry
    expect(seen).toEqual(['step/forward/false', 'jump/backward/true']);
  });

  test('a restore (the load itself) is instant and has no direction', () => {
    // The Deck registers behaviors only after its first render, so drive the
    // controller directly to see the cause the load uses.
    const root = abcDeck();
    const slide = root.querySelector('section.slide') as HTMLElement;
    const controller = new StepController({ root, refresh: () => {} });
    const seen: string[] = [];
    controller.api.define({
      match: '#a',
      apply(_m, state, ctx) {
        seen.push(`${ctx.cause}/${ctx.direction}/${ctx.instant}/${state}`);
      },
    });
    controller.commit(slide, 1, { cause: 'restore', direction: 'none' });
    expect(seen).toEqual(['restore/none/true/current']);
    controller.destroy();
  });

  test('under reduced motion a press is instant too', () => {
    vi.stubGlobal(
      'matchMedia',
      (query: string) => ({ matches: query.includes('reduce') }),
    );
    try {
      const deck = enhance(abcDeck());
      const { seen, behavior } = causes();
      deck.steps.define(behavior);
      deck.nextStep();
      expect(seen).toEqual(['enter/none/true', 'step/forward/true']);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('the instant option', () => {
  test('makes a press instant and turns the slide transition off', () => {
    const root = abcDeck();
    const deck = enhance(root, { instant: true });
    const seen: string[] = [];
    deck.steps.define({
      match: '#a',
      apply(_m, _s, ctx) {
        seen.push(`${ctx.cause}/${ctx.instant}/${ctx.reducedMotion}`);
      },
    });
    deck.nextStep();
    expect(seen).toEqual(['enter/true/true', 'step/true/true']);
    expect(root.hasAttribute('data-emiljs-transition')).toBe(false);
  });

  test('is off by default: a press animates and the transition is on', () => {
    const root = abcDeck();
    const deck = enhance(root);
    const seen: boolean[] = [];
    deck.steps.define({
      match: '#a',
      apply(_m, _s, ctx) {
        seen.push(ctx.instant);
      },
    });
    deck.nextStep();
    expect(seen).toEqual([true, false]);
    expect(root.getAttribute('data-emiljs-transition')).toBe('fade');
  });
});

describe('events carry the change', () => {
  test('stepchange has from, direction, cause and the elements shown and hidden', () => {
    const deck = enhance(abcDeck());
    const payloads: DeckEventPayload[] = [];
    deck.on('stepchange', (p) => payloads.push(p));
    deck.nextStep();
    deck.nextStep();
    deck.prevStep();
    const [first, second, back] = payloads;
    expect(first).toMatchObject({ from: 0, step: 1, direction: 'forward', cause: 'step' });
    expect(first!.shown!.map((m) => m.el.id)).toEqual(['a', 'b']);
    expect(first!.hidden).toEqual([]);
    expect(second!.shown!.map((m) => m.el.id)).toEqual(['c']);
    expect(back).toMatchObject({ from: 2, step: 1, direction: 'backward' });
    expect(back!.hidden!.map((m) => m.el.id)).toEqual(['c']);
  });

  test('slidechange carries the cause and direction of the move', () => {
    const deck = enhance(abcDeck());
    const payloads: DeckEventPayload[] = [];
    deck.on('slidechange', (p) => payloads.push(p));
    deck.go(1);
    deck.prev();
    expect(payloads.map((p) => [p.cause, p.direction])).toEqual([
      ['jump', 'forward'],
      ['enter', 'backward'],
    ]);
  });
});

describe('before and snapshot', () => {
  test('before runs while the DOM is untouched and its result reaches apply', () => {
    const deck = enhance(abcDeck());
    const seen: string[] = [];
    deck.steps.define({
      match: '#a',
      before(m, change: StepChange) {
        seen.push(
          `before:${m.el.getAttribute('data-emiljs-step-state')}:${change.to}`,
        );
        return `snap-${m.el.getAttribute('data-emiljs-step-state')}`;
      },
      apply(m, _state, ctx: StepContext) {
        seen.push(
          `apply:${m.el.getAttribute('data-emiljs-step-state')}:${String(ctx.snapshot)}`,
        );
      },
    });
    seen.length = 0;
    deck.nextStep();
    expect(seen).toEqual(['before:before:1', 'apply:current:snap-before']);
  });
});

describe('supersession and idle', () => {
  test('a timer is cancelled when a newer change supersedes it', () => {
    vi.useFakeTimers();
    const deck = enhance(abcDeck());
    const fired: string[] = [];
    deck.steps.define({
      match: '#a',
      apply(m, state, ctx) {
        if (state === 'current') ctx.after(100, () => fired.push('late'));
        else fired.push(`${state}`);
      },
    });
    fired.length = 0;
    deck.nextStep(); // current: starts a timer
    deck.prevStep(); // back to before: supersedes it
    vi.advanceTimersByTime(500);
    expect(fired).toEqual(['before']);
  });

  test('the signal is aborted by a newer change, and a timer that is not superseded fires', () => {
    vi.useFakeTimers();
    const deck = enhance(abcDeck());
    const signals: AbortSignal[] = [];
    const fired: string[] = [];
    deck.steps.define({
      match: '#a',
      apply(_m, state, ctx) {
        signals.push(ctx.signal);
        if (state === 'current') ctx.after(50, () => fired.push('ok'));
      },
    });
    deck.nextStep();
    expect(signals.at(-1)!.aborted).toBe(false);
    vi.advanceTimersByTime(60);
    expect(fired).toEqual(['ok']);
    deck.nextStep(); // a: current to after
    expect(signals.at(-2)!.aborted).toBe(true);
  });

  test('frame callbacks are cancelled the same way', () => {
    vi.useFakeTimers();
    const deck = enhance(abcDeck());
    const fired: string[] = [];
    deck.steps.define({
      match: '#a',
      apply(_m, state, ctx) {
        if (state === 'current') ctx.frame(() => fired.push('frame'));
      },
    });
    deck.nextStep();
    deck.prevStep();
    vi.advanceTimersByTime(100);
    expect(fired).toEqual([]);
  });

  test('idle resolves when timers are done, and the busy marker follows', async () => {
    vi.useFakeTimers();
    const root = abcDeck();
    const deck = enhance(root);
    deck.steps.define({
      match: '#a',
      apply(_m, state, ctx) {
        if (state === 'current') ctx.after(50, () => {});
      },
    });
    await expect(deck.steps.idle()).resolves.toBeUndefined();
    deck.nextStep();
    expect(root.hasAttribute('data-emiljs-steps-busy')).toBe(true);
    let done = false;
    void deck.steps.idle().then(() => (done = true));
    await Promise.resolve();
    expect(done).toBe(false);
    vi.advanceTimersByTime(60);
    await Promise.resolve();
    expect(done).toBe(true);
    expect(root.hasAttribute('data-emiljs-steps-busy')).toBe(false);
  });

  test('leaving a slide cancels what it had in flight', () => {
    vi.useFakeTimers();
    const deck = enhance(abcDeck());
    const fired: string[] = [];
    deck.steps.define({
      match: '#a',
      apply(_m, state, ctx) {
        if (state === 'current') ctx.after(100, () => fired.push('late'));
      },
    });
    deck.nextStep();
    deck.go(1);
    vi.advanceTimersByTime(500);
    expect(fired).toEqual([]);
  });
});

describe('settle', () => {
  test('runs once per change, after every apply, with every member of the behavior', () => {
    const deck = enhance(abcDeck());
    const log: string[] = [];
    deck.steps.define({
      match: '[data-step]',
      apply(m) {
        log.push(`apply:${m.el.id}`);
      },
      settle(change, members) {
        log.push(
          `settle:${change.to}:${members.map((m) => `${m.el.id}=${m.state}`).join(',')}`,
        );
      },
    });
    log.length = 0;
    deck.nextStep();
    expect(log).toEqual([
      'apply:a',
      'apply:b',
      'settle:1:a=current,b=current,c=before',
    ]);
  });

  test('is not called when none of its members changed', () => {
    const root = makeDeck({ count: 1 });
    addToSlide(
      root,
      0,
      '<p data-step id="x">x</p><p data-step data-step-at="5" id="y">y</p>',
    );
    const deck = enhance(root);
    const calls: string[] = [];
    deck.steps.define({
      match: '#y',
      apply() {},
      settle() {
        calls.push('settle');
      },
    });
    calls.length = 0;
    deck.nextStep(); // x appears, y does not change
    expect(calls).toEqual([]);
  });
});

describe('prepare', () => {
  test('runs once per member per entry and its cleanup runs on leaving and on destroy', () => {
    const deck = enhance(abcDeck());
    const log: string[] = [];
    deck.steps.define({
      match: '#a',
      prepare() {
        log.push('prepare');
        return () => log.push('cleanup');
      },
      apply() {},
    });
    deck.nextStep();
    deck.nextStep();
    expect(log).toEqual(['prepare']);
    deck.go(1);
    expect(log).toEqual(['prepare', 'cleanup']);
    deck.go(0);
    expect(log).toEqual(['prepare', 'cleanup', 'prepare']);
    deck.destroy();
    expect(log).toEqual(['prepare', 'cleanup', 'prepare', 'cleanup']);
  });
});

describe('define, rescan and claim', () => {
  test('a late define applies to the current slide at once and leaves other behaviors alone', () => {
    const deck = enhance(abcDeck());
    const first = logger('#a');
    deck.steps.define(first.behavior);
    deck.nextStep();
    first.log.length = 0;
    const second = logger('#c');
    deck.steps.define(second.behavior);
    expect(second.log).toEqual(['c:before:0:i']);
    expect(first.log).toEqual([]);
  });

  test('claim gives a step element a width only a script knew', () => {
    const root = makeDeck({ count: 2 });
    addToSlide(root, 0, '<div data-step id="carousel"></div>');
    const deck = enhance(root);
    const steps: number[] = [];
    deck.on('stepchange', (p) => steps.push(p.steps));
    deck.steps.claim(root.querySelector('#carousel')!, 3);
    for (let i = 0; i < 3; i++) deck.nextStep();
    expect(deck.index).toBe(0);
    expect(steps).toEqual([3, 3, 3]);
    deck.nextStep();
    expect(deck.index).toBe(1);
  });

  test('a claim made inside a hook applies right after the change', async () => {
    const root = makeDeck({ count: 2 });
    addToSlide(root, 0, '<div data-step id="carousel"></div>');
    const deck = enhance(root);
    const widths: number[] = [];
    deck.steps.define({
      match: '#carousel',
      prepare(m) {
        deck.steps.claim(m.el, 2);
      },
      apply(m) {
        widths.push(m.width);
      },
    });
    await Promise.resolve();
    deck.nextStep();
    deck.nextStep();
    expect(deck.index).toBe(0);
    expect(widths).toContain(2);
  });

  test('claim refuses an element that is not a step, and a bad count', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const root = makeDeck({ count: 1 });
    addToSlide(root, 0, '<p id="plain">x</p><p data-step id="s">y</p>');
    const deck = enhance(root);
    deck.steps.claim(root.querySelector('#plain') as HTMLElement, 2);
    deck.steps.claim(root.querySelector('#s') as HTMLElement, 0);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  test('claim(el, null) drops the claim', () => {
    const root = makeDeck({ count: 2 });
    addToSlide(root, 0, '<div data-step id="c"></div>');
    const deck = enhance(root);
    const el = root.querySelector('#c') as HTMLElement;
    deck.steps.claim(el, 4);
    deck.steps.claim(el, null);
    deck.nextStep();
    deck.nextStep();
    expect(deck.index).toBe(1);
  });

  test('rescan picks up steps a script added, and applies them without restarting the rest', () => {
    const root = makeDeck({ count: 2 });
    addToSlide(root, 0, '<p data-step id="one">1</p>');
    const deck = enhance(root);
    const { behavior, log } = logger();
    deck.steps.define(behavior);
    deck.nextStep();
    log.length = 0;
    root
      .querySelectorAll('section.slide')[0]!
      .insertAdjacentHTML('beforeend', '<p data-step id="two">2</p>');
    deck.steps.rescan();
    expect(log).toEqual(['two:before:0:i']);
    deck.nextStep();
    expect(deck.index).toBe(0);
    expect(log.at(-1)).toBe('two:current:1');
  });

  test('rescan clamps a step that no longer exists', () => {
    const root = makeDeck({ count: 1 });
    addToSlide(root, 0, '<p data-step id="a">a</p><p data-step id="b">b</p>');
    const deck = enhance(root);
    deck.nextStep();
    deck.nextStep();
    root.querySelector('#b')!.remove();
    deck.steps.rescan();
    const slide = root.querySelector('section.slide')!;
    expect(slide.getAttribute('data-emiljs-step')).toBe('1');
  });
});

describe('destroy', () => {
  test('cancels timers, clears the busy marker and every stamp', () => {
    vi.useFakeTimers();
    const root = abcDeck();
    const deck = enhance(root);
    const fired: string[] = [];
    deck.steps.define({
      match: '#a',
      apply(_m, state, ctx) {
        if (state === 'current') ctx.after(50, () => fired.push('late'));
      },
    });
    deck.nextStep();
    deck.destroy();
    vi.advanceTimersByTime(200);
    expect(fired).toEqual([]);
    expect(root.hasAttribute('data-emiljs-steps-busy')).toBe(false);
    expect(root.querySelector('[data-emiljs-step-state]')).toBeNull();
  });
});

describe('context geometry', () => {
  test('scale and toSlide convert a viewport rectangle into surface units', () => {
    const root = makeDeck({ count: 1 });
    addToSlide(root, 0, '<p data-step id="a">a</p>');
    const slide = root.querySelector('section.slide') as HTMLElement;
    const surface = document.createElement('div');
    surface.className = 'emiljs-surface';
    slide.appendChild(surface);
    Object.defineProperty(surface, 'offsetWidth', { value: 1280 });
    surface.getBoundingClientRect = () =>
      ({ left: 100, top: 50, width: 640, height: 360 }) as DOMRect;
    const deck = enhance(root);
    let seen: { scale: number; box: unknown } | null = null;
    deck.steps.define({
      match: '#a',
      apply(_m, _s, ctx) {
        seen = {
          scale: ctx.scale,
          box: ctx.toSlide({
            left: 164,
            top: 82,
            width: 32,
            height: 16,
          } as DOMRect),
        };
      },
    });
    expect(seen).toEqual({
      scale: 0.5,
      box: { x: 128, y: 64, width: 64, height: 32 },
    });
  });
});

describe('payload', () => {
  test('is the element’s own data-step-* attributes, camel-cased, without the structural keys', () => {
    const root = makeDeck({ count: 1 });
    addToSlide(
      root,
      0,
      '<div data-step data-step-at="1" data-step-count="2" data-step-turn-id="7" data-step-note="hi" id="g"></div>',
    );
    const deck = enhance(root);
    let payload: Record<string, string> | null = null;
    deck.steps.define({
      match: '#g',
      apply(m) {
        payload = m.payload;
      },
    });
    expect(payload).toEqual({ turnId: '7', note: 'hi' });
  });
});
