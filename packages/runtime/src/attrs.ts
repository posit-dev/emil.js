/**
 * Deck-mode DOM markers, shared so the vanilla `Deck` and the React renderer
 * use identical attribute/class names (the runtime stylesheet keys off these).
 */

/** Marks the current slide (drives `display: block` + transition in deck mode). */
export const CURRENT_ATTR = 'data-emiljs-current';

/** Selects the active transition on the container (`fade` | `slide`). */
export const TRANSITION_ATTR = 'data-emiljs-transition';

/** The autoplay pause/resume control button class. */
export const CONTROL_CLASS = 'emiljs-autoplay-toggle';
