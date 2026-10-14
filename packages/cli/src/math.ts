/**
 * The math hook every build path registers (SPEC A36): `$...$` and `$$...$$`
 * rendered by `@emiljs/math-katex`, so a deck's formulas come out the same from
 * `emiljs build`, `dev`, `export` and the embedded build Quarto runs. Unlike
 * highlighting there is nothing to configure or load: the renderer is
 * synchronous and always on, and a deck with no math never calls it.
 */
import type { RenderMath } from '@emiljs/core';
import { createMathRenderer } from '@emiljs/math-katex';
import type { BuildWarning } from './warnings.js';

export function mathHook(warn?: (warning: BuildWarning) => void): RenderMath {
  return createMathRenderer({
    onError: (message, tex) =>
      warn?.({
        code: 'MATH_INVALID',
        message: `math: could not render \`${tex.trim().slice(0, 60)}\` (${message}); it is left as text`,
      }),
  });
}
