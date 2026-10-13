/**
 * Syntax highlighting for `build`/`export` (issue #23). It is on by default
 * (`shiki: false` opts out), and `shiki-style:` names the Shiki theme.
 * The keys are prefixed with the engine, not `highlight`, because Quarto owns
 * `highlight-style` and `syntax-highlighting`, and the same keys then work
 * unchanged in both tools. Setup is async (Shiki loads grammars), so it runs
 * here ahead of the synchronous `build()`, the same way provider fonts do, and
 * its result is handed in as `BuildOptions.highlighter`.
 */
import type { DocumentConfig } from '@emiljs/core';
import {
  highlightMode,
  readHighlightSetup,
  shikiStyleFor,
  toHighlighter,
  type HighlightKeys,
  type Highlighter,
} from './highlight-setup.js';

export type { HighlightKeys, Highlighter };
export { highlightMode, readHighlightSetup, shikiStyleFor, toHighlighter };

/**
 * Resolves the deck's `shiki:` choice to a ready highlighter, or `undefined`
 * when the deck has no fenced code or sets `shiki: false` (highlighting is on by
 * default, and no highlighter is created for a deck with nothing to highlight). `source` is the deck's Markdown, used to
 * load only the languages its fences use; `deckDir` is where `shiki-langs`
 * paths resolve from.
 */
export async function loadHighlighter(
  frontmatter: HighlightKeys & Pick<DocumentConfig, 'theme'>,
  source: string,
  deckDir: string,
): Promise<Highlighter | undefined> {
  const mode = highlightMode(frontmatter, source);
  if (mode === 'off') return undefined;
  const { createShikiHighlighter, fenceLanguages } =
    await import('@emiljs/highlight-shiki');
  const setup = readHighlightSetup(frontmatter, deckDir);
  const shiki = await createShikiHighlighter({
    theme: shikiStyleFor(frontmatter),
    customTheme: setup.theme,
    langs: fenceLanguages(source),
    grammars: setup.grammars,
    aliases: setup.aliases,
  });
  return toHighlighter(shiki, setup, mode);
}
