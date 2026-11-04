/**
 * The embedded build's highlighter loader: the sync counterpart of
 * `../highlight.ts`. It statically imports the curated Shiki set (the single
 * file cannot load grammars on demand), so it lives here, outside the library
 * entry, and only the bundle pays for it. A deck's own grammars
 * (the `shiki` entry's `langs`) are plain JSON files read from the deck folder,
 * so they add nothing to the bundle.
 */
import {
  createEmbeddedHighlighter,
  fenceLanguages,
  shikiExtension,
} from '@emiljs/ext-shiki/embedded';
import type { DocumentConfig } from '@emiljs/core';
import {
  highlightMode,
  readHighlightSetup,
  shikiStyleFor,
  shikiThemesFor,
  toHighlighter,
  type HighlightKeys,
  type Highlighter,
} from '../highlight-setup.js';

export function loadEmbeddedHighlighter(
  frontmatter: HighlightKeys & Pick<DocumentConfig, 'theme'>,
  source: string,
  deckDir: string,
): Highlighter | undefined {
  const mode = highlightMode(frontmatter, source);
  if (mode === 'off') return undefined;
  const setup = readHighlightSetup(frontmatter, deckDir);
  const shiki = createEmbeddedHighlighter({
    theme: shikiStyleFor(frontmatter),
    customTheme: setup.theme,
    themes: shikiThemesFor(frontmatter),
    customThemes: setup.themes,
    langs: fenceLanguages(source),
    grammars: setup.grammars,
    aliases: setup.aliases,
  });
  return toHighlighter(shiki, shikiExtension(shiki), setup, mode);
}
