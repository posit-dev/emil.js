/**
 * Keyboard bindings. Keyed on `KeyboardEvent.key` only — never `keyCode`/`which`
 * — so bindings are layout- and locale-safe (DESIGN 3, the explicit reveal fix).
 * The table is data-driven so it can be remapped or localized.
 */
export type KeyAction =
  'next' | 'prev' | 'nextStep' | 'prevStep' | 'first' | 'last';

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
};

/** Resolve a keydown event to an action, or null if unbound / modified. */
export function resolveKey(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>,
  bindings: Record<string, KeyAction> = DEFAULT_BINDINGS,
): KeyAction | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  return bindings[event.key] ?? null;
}
