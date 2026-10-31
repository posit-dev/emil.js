/**
 * The step behavior API on the React deck. These mirror the vanilla runtime's
 * `steps-controller.test.ts`: a React-hosted deck runs the same behaviors with
 * the same guarantees (absolute `apply`, supersession, instant jumps), driven
 * through `useEmilDeck().stepsApi` instead of `deck.steps`.
 */
import type { StepBehavior } from '@emiljs/runtime';
import { act, cleanup, render } from '@testing-library/react';
import { StrictMode, type ReactElement } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Deck, useEmilDeck } from '../src/index.js';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  cleanup();
});

const SRC = `# One

<p data-step id="a">a</p>
<p data-step id="b">b</p>

***

# Two
`;

let ctx: ReturnType<typeof useEmilDeck> | null = null;
function Capture(): null {
  ctx = useEmilDeck();
  return null;
}

const root = () => document.querySelector<HTMLElement>('.emiljs')!;

function press(key: string): void {
  act(() => {
    root().dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    );
  });
}

function logger(match = '[data-step]') {
  const log: string[] = [];
  const behavior: StepBehavior = {
    match,
    apply(m, state, c) {
      log.push(`${m.el.id}:${state}:${c.local}${c.instant ? ':i' : ''}`);
    },
  };
  return { behavior, log };
}

function mount(wrap: (el: ReactElement) => ReactElement = (el) => el) {
  return render(
    wrap(
      <Deck source={SRC} mode="deck">
        <Capture />
      </Deck>,
    ),
  );
}

describe('stepsApi on the React deck', () => {
  test('a behavior defined after mount applies at once, then once per press with the absolute state', () => {
    mount();
    const { behavior, log } = logger();
    act(() => ctx!.stepsApi.define(behavior));
    expect(log).toEqual(['a:before:0:i', 'b:before:0:i']);
    log.length = 0;
    press('ArrowRight');
    expect(log).toEqual(['a:current:1']);
    press('ArrowRight');
    expect(log).toEqual(['a:current:1', 'a:after:1', 'b:current:1']);
  });

  test('a press animates; a jump does not', () => {
    mount();
    const seen: string[] = [];
    act(() =>
      ctx!.stepsApi.define({
        match: '#a',
        apply(_m, _s, c) {
          seen.push(`${c.cause}/${c.direction}/${c.instant}`);
        },
      }),
    );
    seen.length = 0;
    press('ArrowRight');
    act(() => ctx!.goToStep(0, 2));
    expect(seen).toEqual(['step/forward/false', 'jump/forward/true']);
  });

  test('the instant option makes a press instant and drops the slide transition', () => {
    render(
      <Deck source={SRC} mode="deck" options={{ instant: true }}>
        <Capture />
      </Deck>,
    );
    const seen: string[] = [];
    act(() =>
      ctx!.stepsApi.define({
        match: '#a',
        apply(_m, _s, c) {
          seen.push(`${c.cause}/${c.instant}`);
        },
      }),
    );
    press('ArrowRight');
    expect(seen).toEqual(['enter/true', 'step/true']);
    expect(root().hasAttribute('data-emiljs-transition')).toBe(false);
  });

  test('going back runs in reverse member order', () => {
    mount();
    const { behavior, log } = logger();
    act(() => ctx!.stepsApi.define(behavior));
    press('ArrowRight');
    press('ArrowRight');
    log.length = 0;
    press('ArrowLeft');
    expect(log).toEqual(['b:before:0', 'a:current:1']);
  });

  test('a timer is cancelled when a newer change supersedes it', () => {
    vi.useFakeTimers();
    mount();
    const fired: string[] = [];
    act(() =>
      ctx!.stepsApi.define({
        match: '#a',
        apply(_m, state, c) {
          if (state === 'current') c.after(100, () => fired.push('late'));
        },
      }),
    );
    press('ArrowRight');
    press('ArrowLeft');
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(fired).toEqual([]);
  });

  test('idle resolves once a timer is done', async () => {
    vi.useFakeTimers();
    mount();
    act(() =>
      ctx!.stepsApi.define({
        match: '#a',
        apply(_m, state, c) {
          if (state === 'current') c.after(50, () => {});
        },
      }),
    );
    press('ArrowRight');
    expect(root().hasAttribute('data-emiljs-steps-busy')).toBe(true);
    let done = false;
    void ctx!.stepsApi.idle().then(() => (done = true));
    await act(async () => {
      vi.advanceTimersByTime(60);
    });
    expect(done).toBe(true);
    expect(root().hasAttribute('data-emiljs-steps-busy')).toBe(false);
  });

  test('claim gives a step element a width only a script knew', () => {
    render(
      <Deck
        source={`# One\n\n<div data-step id="car"></div>\n\n***\n\n# Two\n`}
        mode="deck"
      >
        <Capture />
      </Deck>,
    );
    act(() => ctx!.stepsApi.claim(root().querySelector('#car')!, 3));
    expect(ctx!.steps).toBe(3);
    press('ArrowRight');
    press('ArrowRight');
    press('ArrowRight');
    expect(ctx!.index).toBe(0);
    press('ArrowRight');
    expect(ctx!.index).toBe(1);
  });

  test('rescan picks up a step a script added', () => {
    mount();
    const { behavior, log } = logger();
    act(() => ctx!.stepsApi.define(behavior));
    log.length = 0;
    act(() => {
      root()
        .querySelector('section.slide')!
        .insertAdjacentHTML('beforeend', '<p data-step id="c">c</p>');
      ctx!.stepsApi.rescan();
    });
    expect(ctx!.steps).toBe(3);
    expect(log).toEqual(['c:before:0:i']);
  });

  test('a behavior defined during a child’s first render, before the container mounts, is not lost', () => {
    const { behavior, log } = logger('#b');
    let defined = false;
    function Early(): null {
      const deck = useEmilDeck();
      if (!defined) {
        defined = true;
        // No controller exists yet: this is queued and replayed on creation.
        deck.stepsApi.define(behavior);
      }
      return null;
    }
    render(
      <Deck source={SRC} mode="deck">
        <Early />
      </Deck>,
    );
    expect(log).toEqual(['b:before:0:i']);
    press('ArrowRight');
    press('ArrowRight');
    expect(log.at(-1)).toBe('b:current:1');
  });

  test('a StrictMode remount keeps the behaviors and does not double-apply a step', () => {
    mount((el) => <StrictMode>{el}</StrictMode>);
    const { behavior, log } = logger('#a');
    act(() => ctx!.stepsApi.define(behavior));
    log.length = 0;
    press('ArrowRight');
    expect(log).toEqual(['a:current:1']);
  });

  test('unmounting cancels timers, clears the busy marker and every stamp', () => {
    vi.useFakeTimers();
    const view = mount();
    const fired: string[] = [];
    act(() =>
      ctx!.stepsApi.define({
        match: '#a',
        apply(_m, state, c) {
          if (state === 'current') c.after(50, () => fired.push('late'));
        },
      }),
    );
    press('ArrowRight');
    const el = root();
    view.unmount();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(fired).toEqual([]);
    expect(el.hasAttribute('data-emiljs-steps-busy')).toBe(false);
    expect(el.querySelector('[data-emiljs-step-state]')).toBeNull();
  });
});
