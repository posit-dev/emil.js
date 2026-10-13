/**
 * `@emiljs/highlight-shiki`: Shiki syntax highlighting as a `highlightCode`
 * hook for `@emiljs/core`'s `setMarkdownHooks` (SPEC A20).
 *
 * The hook is synchronous (markdown-it's `highlight` option is), but Shiki's
 * highlighter is created asynchronously. So `createShikiHighlighter` is the
 * async step (run it once, before rendering): it loads the theme and the
 * languages the deck uses, and the returned `highlightCode` is then a plain
 * sync function. Languages that were not loaded (or that Shiki does not know)
 * return `undefined`, which core renders as an ordinary unhighlighted block.
 *
 * Output is Shiki's own `<pre class="shiki ..." style="..."><code>` with
 * inline colors, so it is trusted-mode only: the untrusted (`sanitize`) path
 * strips the inline styles and leaves plain text in `<span>`s.
 */
import { createHighlighter, bundledLanguages, bundledThemes } from 'shiki';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';

export const DEFAULT_THEME = 'github-light';

export interface ShikiHighlighterOptions {
  /** A Shiki bundled theme name (default `github-light`). */
  theme?: string;
  /** Languages to load, by Shiki id or alias; see `fenceLanguages` to collect a deck's. */
  langs?: readonly string[];
}

export interface ShikiHighlighter {
  /** Pass to `setMarkdownHooks({ highlightCode })`. */
  highlightCode: (code: string, lang: string) => string | undefined;
  /** Stylesheet to ship with the deck (see `SHIKI_CSS`). */
  css: string;
}

/**
 * Shiki paints its own `<pre>` background and token colors inline. emil.js's
 * base rules also give every `code` a background (`--emiljs-code-bg`), which
 * would paint a second, differently colored box over Shiki's inside the
 * `<pre>`, so the inner `code` is made transparent here.
 */
export const SHIKI_CSS = `.emiljs .slide pre.shiki {
  overflow: auto;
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

export async function createShikiHighlighter(
  options: ShikiHighlighterOptions = {},
): Promise<ShikiHighlighter> {
  const theme = options.theme ?? DEFAULT_THEME;
  if (!(theme in bundledThemes)) {
    throw new Error(
      `highlight-style: "${theme}" is not a Shiki theme (see https://shiki.style/themes)`,
    );
  }
  const langs = (options.langs ?? []).filter((l) => l in bundledLanguages);

  const highlighter = await createHighlighter({
    themes: [theme],
    langs,
    engine: createJavaScriptRegexEngine(),
  });
  const loaded = new Set(highlighter.getLoadedLanguages());

  return {
    highlightCode: (code, lang) => {
      const id = lang.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
      if (!id || !loaded.has(id)) return undefined;
      return highlighter.codeToHtml(code, { lang: id, theme });
    },
    css: SHIKI_CSS,
  };
}
