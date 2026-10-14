/**
 * Math for the canvas (SPEC A36): `$...$` and `$$...$$` rendered by the same
 * KaTeX hook `emiljs build` and the Quarto format use, so a formula looks the
 * same in the editor as in the built deck. It is registered with core's
 * module-level hooks (`setMarkdownHooks`, which replaces the whole set), so the
 * highlighter registration in `deckHighlight.ts` includes it too.
 */
import { setMarkdownHooks } from '@emiljs/core';
import { createMathRenderer } from '@emiljs/math-katex';

export const renderMath = createMathRenderer();

/** Registers math alone; called once at startup, before the first render. */
export function registerMath(): void {
  setMarkdownHooks({ renderMath });
}
