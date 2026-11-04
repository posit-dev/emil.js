/**
 * Syntax highlighting for `build`/`export` (issue #23). It is the built-in
 * `shiki` extension, on by default (`enabled: false` on its `extensions:` entry
 * opts out), and the entry's `options.style` names the Shiki theme. Setup is
 * async (Shiki loads grammars), so it runs here ahead of the synchronous
 * `build()`, the same way provider fonts do, and its result is registered as a
 * built-in default (`loadExtensions`, or `BuildOptions.highlighter`).
 */
import type { DocumentConfig } from '@emiljs/core';
import {
  highlightMode,
  readHighlightSetup,
  shikiSetting,
  shikiStyleFor,
  shikiThemesFor,
  toHighlighter,
  type HighlightKeys,
  type Highlighter,
} from './highlight-setup.js';

export type { HighlightKeys, Highlighter };
export type { ShikiOptions, ShikiSetting } from './highlight-setup.js';
export {
  highlightMode,
  readHighlightSetup,
  shikiSetting,
  shikiStyleFor,
  shikiThemesFor,
  toHighlighter,
};

/**
 * Resolves the deck's `shiki` entry to a ready highlighter, or `undefined`
 * when the deck has no fenced code or disables it (highlighting is on by
 * default, and no highlighter is created for a deck with nothing to highlight).
 * `source` is the deck's Markdown, used to load only the languages its fences
 * use; `deckDir` is where the entry's `langs` paths resolve from.
 */
export async function loadHighlighter(
  frontmatter: HighlightKeys & Pick<DocumentConfig, 'theme'>,
  source: string,
  deckDir: string,
): Promise<Highlighter | undefined> {
  const mode = highlightMode(frontmatter, source);
  if (mode === 'off') return undefined;
  const { createShikiHighlighter, fenceLanguages, shikiExtension } =
    await import('@emiljs/ext-shiki');
  const setup = readHighlightSetup(frontmatter, deckDir);
  const shiki = await createShikiHighlighter({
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
