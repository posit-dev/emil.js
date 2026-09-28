import { describe, expect, test } from 'vitest';
import { fallbackChain, TOKEN_DEFS } from '../src/tokens.js';

// Regression coverage for the Grammar of Slides phase-1 content-role tokens:
// bridge.test.ts's CSS-shape checks assert the *emitted* `var()` chain text
// for the pre-existing heading tokens, but nothing previously called
// `fallbackChain()` directly for the new role tokens (title/quote/subtitle/
// attribution color, title/quote font-family) — found while auditing test
// coverage for the tokens this PR adds.
describe('fallbackChain', () => {
  test('title-color falls through header-color to fg (shares the heading chain)', () => {
    expect(fallbackChain('title-color')).toEqual([
      'title-color',
      'header-color',
      'fg',
    ]);
  });

  test('quote-color falls straight to fg, its own branch (not muted)', () => {
    expect(fallbackChain('quote-color')).toEqual(['quote-color', 'fg']);
  });

  test('subtitle-color and attribution-color fall through to muted (a root token, no further fallback)', () => {
    expect(fallbackChain('subtitle-color')).toEqual([
      'subtitle-color',
      'muted',
    ]);
    expect(fallbackChain('attribution-color')).toEqual([
      'attribution-color',
      'muted',
    ]);
  });

  test('title-font-family falls through header-font-family (no further fallback)', () => {
    expect(fallbackChain('title-font-family')).toEqual([
      'title-font-family',
      'header-font-family',
    ]);
  });

  test('quote-font-family falls straight to font-family', () => {
    expect(fallbackChain('quote-font-family')).toEqual([
      'quote-font-family',
      'font-family',
    ]);
  });

  test('a root token (no fallback) is a one-element chain', () => {
    expect(fallbackChain('fg')).toEqual(['fg']);
  });

  // Every fallback name in the registry must itself resolve to a real token
  // (a typo here would silently break a whole chain), and every chain must
  // terminate (no cycles) -- both already load-bearing for the divergence
  // lint (bridge.test.ts) and the theme-authoring fallback-chain contract
  // (DESIGN 5.6), so pin them generically across the whole registry.
  test('every registered fallback points to a real token, and every chain terminates', () => {
    const names = new Set(TOKEN_DEFS.map((t) => t.name));
    for (const def of TOKEN_DEFS) {
      if (def.fallback) expect(names.has(def.fallback)).toBe(true);
      const chain = fallbackChain(def.name);
      expect(new Set(chain).size).toBe(chain.length); // no cycle
      expect(chain[0]).toBe(def.name);
    }
  });
});
