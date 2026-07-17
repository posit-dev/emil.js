import { afterEach, describe, expect, test, vi } from 'vitest';
import { enhance } from '../src/deck.js';
import { AutoTimer } from '../src/timed.js';
import { cleanup, makeDeck } from './support.js';

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe('AutoTimer', () => {
  test('ticks, pauses, and resumes', () => {
    vi.useFakeTimers();
    const tick = vi.fn();
    const timer = new AutoTimer(1000, tick);
    timer.start();
    vi.advanceTimersByTime(2000);
    expect(tick).toHaveBeenCalledTimes(2);
    timer.pause();
    vi.advanceTimersByTime(3000);
    expect(tick).toHaveBeenCalledTimes(2);
    timer.resume();
    vi.advanceTimersByTime(1000);
    expect(tick).toHaveBeenCalledTimes(3);
    timer.stop();
  });
});

describe('deck autoplay (WCAG 2.2.2 controls)', () => {
  test('auto-advances, exposes a pause control, and manual nav overrides', () => {
    vi.useFakeTimers();
    const root = makeDeck({ count: 4 });
    const deck = enhance(root, { autoplay: 1000 });

    const control = root.querySelector<HTMLButtonElement>(
      'button.emiljs-autoplay-toggle',
    )!;
    expect(control).not.toBeNull();
    expect(control.getAttribute('aria-label')).toMatch(/pause/i);

    vi.advanceTimersByTime(1000);
    expect(deck.index).toBe(1);

    // Pause halts auto-advance.
    control.click();
    expect(control.getAttribute('aria-label')).toMatch(/resume/i);
    vi.advanceTimersByTime(3000);
    expect(deck.index).toBe(1);

    // Resume, then manual nav resets the timer (overrides it).
    control.click();
    vi.advanceTimersByTime(600);
    deck.next(); // manual -> index 2, timer restarts
    expect(deck.index).toBe(2);
    vi.advanceTimersByTime(600); // less than a full interval since reset
    expect(deck.index).toBe(2);

    deck.destroy();
    expect(root.querySelector('button.emiljs-autoplay-toggle')).toBeNull();
  });
});
