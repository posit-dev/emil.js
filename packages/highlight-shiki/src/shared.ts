/**
 * What the full and the embedded entries share: the stylesheet, fence scanning,
 * and the `highlightCode` hook built over any Shiki highlighter.
 */

export const DEFAULT_THEME = 'github-light';

export interface ShikiHighlighterOptions {
  /** A Shiki theme name (default `github-light`). */
  theme?: string;
  /** Languages to load, by Shiki id or alias; see `fenceLanguages` to collect a deck's. */
  langs?: readonly string[];
}

export interface ShikiHighlighter {
  /** Pass to `setMarkdownHooks({ highlightCode })`. */
  highlightCode: (code: string, lang: string) => string | undefined;
  /** Stylesheet to ship with the deck (see `SHIKI_CSS`). */
  css: string;
  /**
   * Fence languages the deck uses that this highlighter cannot highlight, so
   * they render as plain blocks. A build reports these as a warning. Names
   * that mean "no highlighting" (`text`, `plain`, ...) are not listed.
   */
  unavailable: string[];
}

/**
 * Shiki paints its own `<pre>` background and token colors inline, because
 * its token colors are chosen for that background (a dark theme's tokens are
 * unreadable on the theme's light code color), so the theme's
 * `--emiljs-code-bg` cannot be used here. emil.js's base rules also give every
 * `code` a background, which would paint a second, differently colored box over
 * Shiki's inside the `<pre>`, so the inner `code` is made transparent. A
 * light Shiki theme's white background would disappear on a white slide, so
 * the box gets a faint border in the block's own text color, which is visible
 * on any slide. Padding, radius and scrolling come from the theme's `pre` rule.
 */
export const SHIKI_CSS = `.emiljs .slide pre.shiki {
  border: 1px solid color-mix(in srgb, currentColor 18%, transparent);
}
.emiljs .slide pre.shiki code {
  background: none;
}
`;

/** The language ids found in a Markdown source's fenced code blocks. */
export function fenceLanguages(markdown: string): string[] {
  const found = new Set<string>();
  const re = /^[ \t]*(?:`{3,}|~{3,})[ \t]*\{?\.?([\w#+.-]+)/gm;
  for (const [, lang] of markdown.matchAll(re)) {
    if (lang) found.add(lang.toLowerCase());
  }
  return [...found];
}

/** Fence names that ask for no highlighting, so they are never "unavailable". */
const PLAIN_LANGS = new Set(['text', 'txt', 'plain', 'plaintext']);

/** The part of a Shiki highlighter the hook needs (core and full both fit). */
export interface HighlighterLike {
  codeToHtml(code: string, options: { lang: string; theme: string }): string;
  getLoadedLanguages(): string[];
}

/**
 * Builds the sync `highlightCode` hook over a ready highlighter, and the list
 * of the deck's fence languages it cannot highlight.
 */
export function makeHighlighter(
  highlighter: HighlighterLike,
  theme: string,
  deckLangs: readonly string[],
): ShikiHighlighter {
  const loaded = new Set(highlighter.getLoadedLanguages());
  return {
    highlightCode: (code, lang) => {
      const id = lang.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
      if (!id || !loaded.has(id)) return undefined;
      return highlighter.codeToHtml(code, { lang: id, theme });
    },
    css: SHIKI_CSS,
    unavailable: deckLangs.filter((l) => !loaded.has(l) && !PLAIN_LANGS.has(l)),
  };
}
