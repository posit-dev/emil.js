/**
 * Turn the shared `StyleEntry[]` (core's single source of truth for inline
 * declarations) into a React style object. Custom properties are valid keys in
 * a React style object and serialize to the same `--prop:value` declarations
 * the string emitter writes (declaration spacing/order is reconciled by the
 * contract normalizer, so the two renderers stay byte-comparable). Returns
 * `undefined` when there are no entries, so React emits no `style` attribute at
 * all (matching the string emitter, which omits it).
 */
import type { CSSProperties } from 'react';
import type { StyleEntry } from '@emiljs/core';

export function styleObject(entries: StyleEntry[]): CSSProperties | undefined {
  if (!entries.length) return undefined;
  return Object.fromEntries(entries) as CSSProperties;
}
