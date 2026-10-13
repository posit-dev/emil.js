/**
 * Syntax highlighting for `build`/`export` (issue #23). A deck turns it on with
 * the `shiki: true` frontmatter key, and `shiki-style:` names the Shiki theme.
 * The keys are prefixed with the engine, not `highlight`, because Quarto owns
 * `highlight-style` and `syntax-highlighting`, and the same keys then work
 * unchanged in both tools. Setup is async (Shiki loads grammars), so it runs
 * here ahead of the synchronous `build()`, the same way provider fonts do, and
 * its result is handed in as `BuildOptions.highlighter`.
 */
import {
  readHighlightSetup,
  toHighlighter,
  type HighlightKeys,
  type Highlighter,
} from './highlight-setup.js';

export type { HighlightKeys, Highlighter };
export { readHighlightSetup, toHighlighter };

/**
 * Resolves the deck's `shiki:` choice to a ready highlighter, or `undefined`
 * when the deck does not ask for one. `source` is the deck's Markdown, used to
 * load only the languages its fences use; `deckDir` is where `shiki-langs`
 * paths resolve from.
 */
export async function loadHighlighter(
  frontmatter: HighlightKeys,
  source: string,
  deckDir: string,
): Promise<Highlighter | undefined> {
  if (frontmatter.shiki !== true) return undefined;
  const { createShikiHighlighter, fenceLanguages } =
    await import('@emiljs/highlight-shiki');
  const setup = readHighlightSetup(frontmatter, deckDir);
  const shiki = await createShikiHighlighter({
    theme: frontmatter['shiki-style'],
    langs: fenceLanguages(source),
    grammars: setup.grammars,
    aliases: setup.aliases,
  });
  return toHighlighter(shiki, setup);
}
