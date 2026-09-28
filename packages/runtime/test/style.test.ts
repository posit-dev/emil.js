import { describe, expect, test } from 'vitest';
import { RUNTIME_CSS } from '../src/style.js';

// Regression (issue #75, SPEC A22): the runtime must never assert a `display`
// of its own. Deck-mode visibility is core's job (`base.css`'s single
// `.slide:not([data-emiljs-current]) { display: none !important }` rule); the
// runtime only ever moves which slide carries the marker. The old shape's
// `display: block !important` on the current slide out-specificitied and
// out-`!important`-ed any theme's own `display` on that slide.
describe('RUNTIME_CSS', () => {
  test('asserts no display value at all', () => {
    expect(RUNTIME_CSS).not.toMatch(/display:/);
  });
});
