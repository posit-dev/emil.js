/**
 * HTML -> Markdown conversion for rich, contentEditable-in-place text editing
 * (issue #57/#129): the user edits the *actual rendered* block element
 * directly (bold looks bold, links are clickable, no separate overlay field),
 * and this converts whatever HTML the browser produces back to this
 * project's Markdown dialect on commit.
 *
 * `@emiljs/core` renders with `MarkdownIt('commonmark', { html: true })` plus
 * `markdown-it-attrs`/`markdown-it-container` (fenced divs, issue #117) --
 * see `packages/core/src/render.ts`. Turndown's built-in rules cover the
 * CommonMark surface (headings, paragraphs, emphasis/strong, inline code,
 * links, images, blockquotes, ordered/unordered lists, code fences, `hr`)
 * fully; it has no notion of this project's fenced-div extension, so callers
 * must never feed it a fenced-div wrapper element itself (only its plain
 * content, or a single content child inside it) -- see `BlockTextEditor`'s
 * wrapper handling.
 */
import TurndownService from 'turndown';

const turndown = new TurndownService({
  headingStyle: 'atx',
  bulletListMarker: '-',
  codeBlockStyle: 'fenced',
});

/**
 * Convert a single rendered block element's `outerHTML` to Markdown. The
 * element's own tag (`h1`-`h6`, `p`, `ul`/`ol`, `blockquote`, `pre`) drives
 * the correct Markdown prefix/structure via Turndown's built-in rules --
 * callers don't need to reconstruct `#`/`-`/`>` markers themselves.
 */
export function elementToMarkdown(el: Element): string {
  return turndown.turndown(el.outerHTML).trim();
}
