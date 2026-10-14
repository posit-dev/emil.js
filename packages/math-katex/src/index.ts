/**
 * KaTeX math for emil.js: the `renderMath` hook of `@emiljs/core`'s
 * `MarkdownHooks` (SPEC A20), writing MathML.
 *
 * KaTeX is run in its `mathml` output mode on purpose. The default
 * (`htmlAndMathml`) adds a layer of styled spans that needs KaTeX's stylesheet
 * and fonts and whose inline styles the sanitizer strips; MathML-only output
 * has no styles, no assets, renders natively in browsers and PDF, and survives
 * the untrusted path's MathML allow-list (SPEC A35). The same function is used
 * by `emiljs build`, the editor and the Quarto format's embedded build, which is
 * what makes a deck render the same through every one of them.
 */
import katex from 'katex';

export interface MathRendererOptions {
  /** TeX macros every formula can use, e.g. `{ '\\R': '\\mathbb{R}' }`. */
  macros?: Record<string, string>;
  /** Called with a message when a formula does not parse (it is then left as literal text). */
  onError?: (message: string, tex: string) => void;
}

/** A `renderMath` hook: a formula's TeX in, MathML out, or `undefined` to leave the source as text. */
export type RenderMath = (
  tex: string,
  displayMode: boolean,
) => string | undefined;

export function createMathRenderer(
  options: MathRendererOptions = {},
): RenderMath {
  // KaTeX writes definitions made inside a formula (`\gdef`) back into the macros
  // object, so each renderer gets its own copy and formulas do not leak into each other.
  const macros = { ...options.macros };
  return (tex, displayMode) => {
    try {
      return katex.renderToString(tex, {
        output: 'mathml',
        displayMode,
        throwOnError: true,
        // `\href` and friends stay unavailable: the output is a deck's content, not a trusted page.
        trust: false,
        strict: 'ignore',
        macros: { ...macros },
      });
    } catch (err) {
      options.onError?.(err instanceof Error ? err.message : String(err), tex);
      return undefined;
    }
  };
}
