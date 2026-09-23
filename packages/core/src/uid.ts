/**
 * Generates opaque slide `uid`s (contract SPEC A15). Only called by editor
 * write-back operations (e.g. `moveSlide`), never by `parse`: assignment is a
 * structural-edit concern, not a parsing concern.
 */
export function generateUid(): string {
  // Prefixed with a letter so the value is always a valid HTML id/attribute
  // token even though it is never emitted into the DOM (A15).
  return `u${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
}
