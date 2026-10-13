/**
 * Syntax highlighting for `build`/`export` (issue #23). A deck turns it on with
 * the `shiki: true` frontmatter key, and `shiki-style:` names the Shiki theme.
 * The keys are prefixed with the engine, not `highlight`, because Quarto owns
 * `highlight-style` and `syntax-highlighting`, and the same keys then work
 * unchanged in both tools. Setup is async (Shiki loads grammars), so it runs
 * here ahead of the synchronous `build()`, the same way provider fonts do, and
 * its result is handed in as `BuildOptions.highlighter`.
 */
import type { DocumentConfig } from '@emiljs/core';

/** A ready highlighter: the sync core hook plus the stylesheet it needs. */
export interface Highlighter {
  highlightCode: (code: string, lang: string) => string | undefined;
  css?: string;
  /** Fence languages in the deck that stay plain blocks (see `ShikiHighlighter`). */
  unavailable?: string[];
}

/**
 * Resolves the deck's `shiki:` choice to a ready highlighter, or `undefined`
 * when the deck does not ask for one. `source` is the deck's Markdown, used to
 * load only the languages its fences use.
 */
export async function loadHighlighter(
  frontmatter: Pick<DocumentConfig, 'shiki' | 'shiki-style'>,
  source: string,
): Promise<Highlighter | undefined> {
  if (frontmatter.shiki !== true) return undefined;
  const { createShikiHighlighter, fenceLanguages } =
    await import('@emiljs/highlight-shiki');
  return createShikiHighlighter({
    theme: frontmatter['shiki-style'],
    langs: fenceLanguages(source),
  });
}
