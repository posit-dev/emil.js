/**
 * Keyboard bindings. Keyed on `KeyboardEvent.key` only — never `keyCode`/`which`
 * — so bindings are layout- and locale-safe (DESIGN 3, the explicit reveal fix).
 * The table is data-driven so it can be remapped or localized.
 */
export type KeyAction =
  'next' | 'prev' | 'nextStep' | 'prevStep' | 'first' | 'last' | 'presenter';

export const DEFAULT_BINDINGS: Record<string, KeyAction> = {
  ArrowRight: 'nextStep',
  ArrowLeft: 'prevStep',
  ArrowDown: 'next',
  ArrowUp: 'prev',
  PageDown: 'next',
  PageUp: 'prev',
  ' ': 'nextStep', // Space
  Spacebar: 'nextStep', // legacy key name
  Home: 'first',
  End: 'last',
  s: 'presenter', // the presenter view (speaker notes, timer), as in reveal.js
  S: 'presenter',
};

/**
 * True when `target` is (or is inside) an editable element -- a
 * `contentEditable` node (e.g. `@emiljs/editor`'s in-place text editing,
 * issue #57/#129) or a form field -- where arrow keys/space/Home/End mean
 * "move the caret"/"type a space", not "navigate the deck". `isContentEditable`
 * is already an inherited property (true for a node inside an editable
 * ancestor, not just an editable node itself), so no manual ancestor walk
 * is needed.
 */
export function isEditableTarget(
  target: EventTarget | null | undefined,
): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT'
  );
}

/** Resolve a keydown event to an action, or null if unbound / modified. */
export function resolveKey(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'> & {
    target?: EventTarget | null;
  },
  bindings: Record<string, KeyAction> = DEFAULT_BINDINGS,
): KeyAction | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  if (isEditableTarget(event.target)) return null;
  return bindings[event.key] ?? null;
}
