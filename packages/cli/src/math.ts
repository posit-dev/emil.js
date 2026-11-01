/**
 * The math every build path registers (SPEC A36): `$...$` and `$$...$$`
 * rendered by `@emiljs/ext-katex`, so a deck's formulas come out the same from
 * `emiljs build`, `dev`, `export` and the embedded build Quarto runs. Unlike
 * highlighting there is nothing to configure or load: the renderer is
 * synchronous and always on, and a deck with no math never calls it.
 */
import type { RenderMath } from '@emiljs/core';
import { createMathRenderer } from '@emiljs/ext-katex';
import type { BuildWarning } from './warnings.js';

/** What a formula that does not parse reports, as a `MATH_INVALID` build warning. */
export function mathOnError(
  warn?: (warning: BuildWarning) => void,
): (message: string, tex: string) => void {
  return (message, tex) =>
    warn?.({
      code: 'MATH_INVALID',
      message: `math: could not render \`${tex.trim().slice(0, 60)}\` (${message}); it is left as text`,
    });
}

export function mathHook(warn?: (warning: BuildWarning) => void): RenderMath {
  return createMathRenderer({ onError: mathOnError(warn) });
}
