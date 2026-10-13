/**
 * Syntax highlighting for `build`/`export` (issue #23). The highlighter is
 * chosen by the deck's `highlight:` frontmatter key (`shiki`, or `false`/absent
 * for none) with `highlight-style:` naming the highlighter's theme. Like the
 * other CLI-only tool options these are read loosely, so they need no contract
 * change. Setup is async (Shiki loads grammars), so it runs here ahead of the
 * synchronous `build()`, the same way provider fonts do, and its result is
 * handed in as `BuildOptions.highlighter`.
 */
import type { DocumentConfig } from '@emiljs/core';
import { InvalidHighlightError } from './errors.js';

/** A ready highlighter: the sync core hook plus the stylesheet it needs. */
export interface Highlighter {
  highlightCode: (code: string, lang: string) => string | undefined;
  css?: string;
}

/** The highlighter engines `highlight:` accepts. */
const ENGINES = ['shiki'] as const;

/**
 * Resolves the deck's `highlight:` choice to a ready highlighter, or
 * `undefined` when the deck asks for none. `source` is the deck's Markdown,
 * used to load only the languages its fences use.
 */
export async function loadHighlighter(
  frontmatter: Pick<DocumentConfig, 'highlight' | 'highlight-style'>,
  source: string,
): Promise<Highlighter | undefined> {
  const choice: unknown = frontmatter.highlight;
  if (choice == null || choice === false) return undefined;
  if (choice !== 'shiki') {
    throw new InvalidHighlightError(
      `highlight: "${String(choice)}" is not a known highlighter ` +
        `(use ${ENGINES.join(' or ')})`,
    );
  }
  const style = frontmatter['highlight-style'];
  const { createShikiHighlighter, fenceLanguages } =
    await import('@emiljs/highlight-shiki');
  return createShikiHighlighter({
    theme: typeof style === 'string' ? style : undefined,
    langs: fenceLanguages(source),
  });
}
