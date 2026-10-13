/**
 * The embedded build's highlighter loader: the sync counterpart of
 * `../highlight.ts`. It statically imports the curated Shiki set (the single
 * file cannot load grammars on demand), so it lives here, outside the library
 * entry, and only the bundle pays for it. A deck's own grammars
 * (`shiki-langs`) are plain JSON files read from the deck folder, so they add
 * nothing to the bundle.
 */
import {
  createEmbeddedHighlighter,
  fenceLanguages,
} from '@emiljs/highlight-shiki/embedded';
import {
  readHighlightSetup,
  toHighlighter,
  type HighlightKeys,
  type Highlighter,
} from '../highlight-setup.js';

export function loadEmbeddedHighlighter(
  frontmatter: HighlightKeys,
  source: string,
  deckDir: string,
): Highlighter | undefined {
  if (frontmatter.shiki !== true) return undefined;
  const setup = readHighlightSetup(frontmatter, deckDir);
  const shiki = createEmbeddedHighlighter({
    theme: frontmatter['shiki-style'],
    langs: fenceLanguages(source),
    grammars: setup.grammars,
    aliases: setup.aliases,
  });
  return toHighlighter(shiki, setup);
}
