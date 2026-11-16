import { describe, expect, test } from 'vitest';
import { fallbackChain, TOKEN_DEFS } from '../src/tokens.js';

// Regression coverage for the Grammar of Slides phase-1 content-role tokens:
// bridge.test.ts's CSS-shape checks assert the *emitted* `var()` chain text
// for the pre-existing heading tokens, but nothing previously called
// `fallbackChain()` directly for the new role tokens (title/quote/subtitle/
// attribution color, title/quote font-family) — found while auditing test
// coverage for the tokens this PR adds.
describe('fallbackChain', () => {
  test('title-color falls through h1-color and header-color to fg (shares the heading chain)', () => {
    expect(fallbackChain('title-color')).toEqual([
      'title-color',
      'h1-color',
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

  // Per-element tokens (issue #19).
  test('per-level heading properties fall through to the general header-* token', () => {
    expect(fallbackChain('h3-font-family')).toEqual([
      'h3-font-family',
      'header-font-family',
    ]);
    expect(fallbackChain('h6-weight')).toEqual(['h6-weight', 'header-weight']);
    expect(fallbackChain('h1-line-height')).toEqual([
      'h1-line-height',
      'header-line-height',
    ]);
  });

  test('per-level heading font-size is a root slot (the scale step is its CSS default)', () => {
    expect(fallbackChain('h2-font-size')).toEqual(['h2-font-size']);
  });

  test('the heading loop registers 4 properties x 6 levels, with unique names', () => {
    const names = TOKEN_DEFS.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const n of [1, 2, 3, 4, 5, 6]) {
      for (const p of ['font-family', 'weight', 'font-size', 'line-height']) {
        expect(names).toContain(`h${n}-${p}`);
      }
    }
  });

  test('element tokens chain to their general parent', () => {
    expect(fallbackChain('link-hover')).toEqual(['link-hover', 'link', 'fg']);
    expect(fallbackChain('pre-bg')).toEqual(['pre-bg', 'code-bg']);
    expect(fallbackChain('pre-color')).toEqual(['pre-color', 'code-color']);
    expect(fallbackChain('blockquote-border')).toEqual([
      'blockquote-border',
      'accent',
    ]);
    expect(fallbackChain('list-marker-color')).toEqual([
      'list-marker-color',
      'accent',
    ]);
  });

  test('inline-element slots are roots (their CSS default is inherit, not fg)', () => {
    for (const name of [
      'code-color',
      'strong-color',
      'em-color',
      'blockquote-color',
      'blockquote-bg',
      'list-gap',
    ]) {
      expect(fallbackChain(name)).toEqual([name]);
    }
  });

  // A third-party theme may rely on these names, and renaming one is breaking
  // (README, "Stability tiers"). Pinning the set makes a promotion or a demotion
  // a deliberate edit to this list, with the README tier table and the docs.
  test('the stable tokens are exactly the documented set', () => {
    const stable = TOKEN_DEFS.filter((t) => t.tier === 'stable')
      .map((t) => t.name)
      .sort();
    expect(stable).toEqual(
      [
        'accent',
        'bg',
        'bg-image',
        'code-bg',
        'font-family',
        'font-size',
        'fg',
        'gap',
        'header-color',
        'header-font-family',
        'line-height',
        'link',
        'margin-bg',
        'mono-font-family',
        'muted',
        'padding',
        'radius',
      ].sort(),
    );
  });

  test('every token added by issue #19 is unstable and carries an editor section', () => {
    const sectioned = TOKEN_DEFS.filter((t) => t.section);
    expect(sectioned.length).toBe(36);
    for (const def of sectioned) expect(def.tier).toBe('unstable');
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
