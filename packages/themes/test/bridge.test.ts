import { fileURLToPath } from 'node:url';
import { compile } from 'sass';
import { describe, expect, test } from 'vitest';
import { TOKENS } from '../src/tokens.js';

// The divergence lint (DESIGN 5.6): compile the bundled theme SCSS and assert
// the `--emiljs-*` custom properties it actually emits are exactly the TOKENS
// registry. A theme that drops a token, adds a stray one, or misspells a stem
// fails here, so the SCSS side, the registry (schema side), and the emitted CSS
// cannot diverge.
const themePath = fileURLToPath(
  new URL('../src/themes/default.scss', import.meta.url),
);

describe('SCSS <-> CSS-var bridge', () => {
  test('the default theme emits exactly the registry token set', () => {
    const { css } = compile(themePath);
    const emitted = [...css.matchAll(/--emiljs-([\w-]+)\s*:/g)].map(
      (m) => m[1],
    );
    expect(new Set(emitted).size).toBe(emitted.length); // no duplicates
    expect([...emitted].sort()).toEqual([...TOKENS].sort());
  });

  test('every emitted property is namespaced under .emiljs', () => {
    const { css } = compile(themePath);
    expect(css).toContain('.emiljs {');
    expect(css).toContain('--emiljs-header-color: #111111');
  });
});
