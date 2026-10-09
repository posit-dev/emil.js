/**
 * The DOM-free deck navigation state machine (DESIGN 5.5). This is the single
 * source of truth for *where* navigation lands: given a `{index, step}` state, a
 * `NavConfig`, and an action, it returns the next state. It touches no DOM and
 * emits no events, so both `@emiljs/runtime`'s `Deck` (vanilla, imperative) and
 * `@emiljs/react`'s hook (declarative) drive the same transitions and cannot
 * drift. Rendering and event emission are each renderer's own concern.
 *
 * Transitions return the *same* state object when nothing changes, so callers
 * can treat identity as a no-op signal (and React skips a re-render for free).
 */
import { normalizeIndex } from './windowing.js';

export interface NavState {
  /** Current slide index. */
  readonly index: number;
  /** Current fragment step within the slide (0 = no fragments revealed). */
  readonly step: number;
}

export interface NavConfig {
  readonly total: number;
  readonly loop: boolean;
  /** Fragment (step) count for the slide at `index`. */
  readonly stepsAt: (index: number) => number;
  /** Slides that sequential navigation passes over (hidden slides, SPEC A33). Explicit jumps (`go`) still land on them. */
  readonly skip?: (index: number) => boolean;
}

export const INITIAL_NAV: NavState = { index: 0, step: 0 };

/** Jump to a slide (clamped or wrapped per `loop`); resets the step to 0. */
export function go(
  state: NavState,
  config: NavConfig,
  index: number,
): NavState {
  const next = normalizeIndex(index, config.total, config.loop);
  if (next === state.index) return state;
  return { index: next, step: 0 };
}

/** Jump to a slide at a specific fragment step (step clamped to the slide's range). */
export function goToStep(
  state: NavState,
  config: NavConfig,
  index: number,
  step: number,
): NavState {
  const next = normalizeIndex(index, config.total, config.loop);
  const clampedStep = Math.max(0, Math.min(step, config.stepsAt(next)));
  if (next === state.index && clampedStep === state.step) return state;
  return { index: next, step: clampedStep };
}

/**
 * The nearest slide in `direction` that sequential navigation lands on:
 * passes over `config.skip` slides, stops at the ends unless looping, and is
 * the current index when there is nowhere to go.
 */
function neighbour(
  state: NavState,
  config: NavConfig,
  direction: 1 | -1,
): number {
  let index = state.index;
  for (let n = 0; n < config.total; n++) {
    const candidate = normalizeIndex(
      index + direction,
      config.total,
      config.loop,
    );
    if (candidate === index || candidate === state.index) return state.index;
    index = candidate;
    if (!config.skip?.(index)) return index;
  }
  return state.index;
}

/** Advance one slide (no-op at the last slide unless looping). */
export function next(state: NavState, config: NavConfig): NavState {
  return go(state, config, neighbour(state, config, 1));
}

/** Retreat one slide (no-op at the first slide unless looping). */
export function prev(state: NavState, config: NavConfig): NavState {
  return go(state, config, neighbour(state, config, -1));
}

/** Reveal the next fragment, or advance to the next slide when fully revealed. */
export function nextStep(state: NavState, config: NavConfig): NavState {
  if (state.step < config.stepsAt(state.index)) {
    return { index: state.index, step: state.step + 1 };
  }
  return next(state, config);
}

/**
 * Hide the last-revealed fragment, or retreat to the previous slide landing with
 * all of its fragments revealed (matching backward navigation in decks).
 */
export function prevStep(state: NavState, config: NavConfig): NavState {
  if (state.step > 0) return { index: state.index, step: state.step - 1 };
  const moved = prev(state, config);
  if (moved === state) return state;
  return { index: moved.index, step: config.stepsAt(moved.index) };
}
