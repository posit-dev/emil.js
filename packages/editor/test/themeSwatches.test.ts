import { describe, expect, test } from 'vitest';
import { TOKEN_DEFS } from '@emiljs/themes';
import { SWATCH_TOKENS } from '../src/themeSwatches.js';

describe('SWATCH_TOKENS', () => {
  test('are registered color tokens, so a rename in the registry cannot orphan one', () => {
    const colors = new Set(
      TOKEN_DEFS.filter((t) => t.group === 'color').map((t) => t.name),
    );
    for (const name of SWATCH_TOKENS) expect(colors.has(name)).toBe(true);
  });

  // The swatches read the computed value of each token, so a token whose value
  // is not a color (`bg-image` is an image list, `none` by default) would show
  // as a broken swatch. They are a palette of their own and are not derived
  // from the stability tier: promoting `bg-image`, `code-bg` and `margin-bg` to
  // stable (issue #552) must not add swatches.
  test('are the palette, not every stable color token', () => {
    expect([...SWATCH_TOKENS]).toEqual([
      'bg',
      'fg',
      'accent',
      'muted',
      'link',
      'header-color',
    ]);
    for (const name of ['bg-image', 'code-bg', 'margin-bg']) {
      expect(SWATCH_TOKENS).not.toContain(name);
    }
  });
});
