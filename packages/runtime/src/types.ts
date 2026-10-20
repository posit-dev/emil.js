/** Public runtime types. */

export type TransitionName = 'fade' | 'slide';

export type Duration = number; // milliseconds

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
   * Keep the URL hash (`#s<n>`, the slide's id) in sync with the current slide:
   * start on the slide it names, update it on every slide change (without
   * adding history entries) and follow `hashchange`. Default `false`; the auto
   * entry turns it on when the page holds a single deck.
   */
  hash?: boolean;
  /**
   * Open the presenter view (speaker notes, next-slide preview, timer) with the
   * `S` key. Default `true`; `false` leaves `S` unbound.
   */
  presenter?: boolean;
}

export type DeckEvent = 'ready' | 'slidechange' | 'stepchange' | 'destroy';

export interface DeckEventPayload {
  index: number;
  total: number;
  step: number;
  steps: number;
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
  on(event: DeckEvent, cb: Handler): void;
  off(event: DeckEvent, cb: Handler): void;
}
