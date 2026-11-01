/** Public runtime types. */
import type {
  StepBehaviorMember,
  StepCause,
  StepDirection,
  StepsApi,
} from './steps/types.js';

export type TransitionName = 'fade' | 'slide';

export type Duration = number; // milliseconds

import type { RuntimeExtension } from './extensions.js';

export interface RuntimeOptions {
  /** Window floor is current ±1; this widens it (never below ±1). */
  viewDistance?: number;
  /** Heavy-media loading horizon, independent of the mounting window. */
  mediaDistance?: number;
  /** Transition between slides; `false` disables. Default `fade`. */
  transition?: TransitionName | false;
  /** Auto-advance interval in ms, or `false` (default). */
  autoplay?: Duration | false;
  /** Wrap from last to first (and back). Default `false`. */
  loop?: boolean;
  /**
   * Keep the URL hash (`#s<n>`, the slide's id, then `/<step>` when a step is
   * showing, as in `#s3/2`) in sync with the deck: start where it points,
   * update it on every slide or step change (without adding history entries)
   * and follow `hashchange`. A link lands without animation, and a step past
   * the slide's last is clamped. Default `false`; the auto entry turns it on
   * when the page holds a single deck.
   */
  hash?: boolean;
  /**
   * Open the presenter view (speaker notes, next-slide preview, timer) with the
   * `S` key. Default `true`; `false` leaves `S` unbound.
   */
  presenter?: boolean;
  /**
   * No animation anywhere: every step change is instant (as under
   * `prefers-reduced-motion`, whatever the setting is) and the slide
   * transition is off. For tests and capture tooling; pair it with
   * `deck.steps.idle()` to wait on a marker instead of a timeout. Default
   * `false`.
   */
  instant?: boolean;
  /**
   * The runtime halves of the deck's extensions (`runtime.code`), run once on
   * this deck after it is enhanced. The CLI's page passes them in; functions
   * cannot come from the JSON config.
   */
  extensions?: RuntimeExtension[];
}

export type DeckEvent = 'ready' | 'slidechange' | 'stepchange' | 'destroy';

export interface DeckEventPayload {
  index: number;
  total: number;
  step: number;
  steps: number;
  /** The step the slide was at before this change (0 on entering it). */
  from?: number;
  direction?: StepDirection;
  cause?: StepCause;
  /** Every step element this change revealed. */
  shown?: StepBehaviorMember[];
  /** Every step element this change hid again. */
  hidden?: StepBehaviorMember[];
}

export type Handler = (payload: DeckEventPayload) => void;

export interface EmilDeck {
  destroy(): void;
  go(index: number): void;
  next(): void;
  prev(): void;
  nextStep(): void;
  prevStep(): void;
  /** Open the presenter view, or bring it forward when already open. */
  openPresenter(): void;
  closePresenter(): void;
  readonly index: number;
  readonly total: number;
  /** Behaviors that run on steps, and the controls around them. */
  readonly steps: StepsApi;
  on(event: DeckEvent, cb: Handler): void;
  off(event: DeckEvent, cb: Handler): void;
}
