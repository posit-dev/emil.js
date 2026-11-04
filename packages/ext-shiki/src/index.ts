/**
 * `@emiljs/ext-shiki`: Shiki syntax highlighting as a `highlightCode`
 * hook for `@emiljs/core`'s `setMarkdownHooks` (SPEC A20).
 *
 * The hook is synchronous (markdown-it's `highlight` option is), but Shiki's
 * highlighter is created asynchronously. So `createShikiHighlighter` is the
 * async step (run it once, before rendering): it loads the theme and the
 * languages the deck uses, and the returned `highlightCode` is then a plain
 * sync function. Languages that were not loaded (or that Shiki does not know)
 * return `undefined`, which core renders as an ordinary unhighlighted block.
 *
 * This entry can load any of Shiki's bundled languages and themes. The
 * `./embedded` entry is the fixed, synchronous subset for the single-file
 * embedded build.
 *
 * Output is Shiki's own `<pre class="shiki ..." style="..."><code>` with
 * inline colors. On the untrusted (`sanitize`) path the token `<span>` colors
 * survive (a span's `style` is not filtered, SPEC A43) and the `<pre>`'s own
 * `style` (background and base color) is stripped.
 */
import {
  createHighlighter,
  bundledLanguages,
  bundledThemes,
  type LanguageRegistration,
  type ThemeRegistrationAny,
} from 'shiki';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import {
  makeHighlighter,
  resolveThemes,
  type ShikiGrammar,
  type ShikiHighlighter,
  type ShikiHighlighterOptions,
} from './shared.js';

export {
  DEFAULT_THEME,
  DEFAULT_DARK_THEME,
  SHIKI_CSS,
  SHIKI_OPTIONS_SCHEMA,
  fenceLanguages,
  resolveThemes,
  shikiExtension,
  type ResolvedThemes,
  type ShikiGrammar,
  type ShikiTheme,
  type ShikiHighlighter,
  type ShikiHighlighterOptions,
} from './shared.js';

/** Every language id (and alias) Shiki bundles, so tools can tell which fences need a grammar file. */
export const SHIKI_LANGUAGES: readonly string[] = Object.keys(bundledLanguages);

export async function createShikiHighlighter(
  options: ShikiHighlighterOptions = {},
): Promise<ShikiHighlighter> {
  const { resolved, sources } = resolveThemes(options);
  for (const { name, custom, option } of sources) {
    if (!custom && !(name in bundledThemes)) {
      throw new Error(
        `shiki option \`${option}\`: "${name}" is not a Shiki theme (see https://shiki.style/themes)`,
      );
    }
  }
  const deckLangs = options.langs ?? [];
  // A fence name the deck's own grammars or aliases cover is not loaded from
  // Shiki's set (and may not be a Shiki name at all).
  const grammars = (options.grammars ?? []) as readonly ShikiGrammar[];
  const aliasTargets = Object.values(options.aliases ?? {}).map((t) =>
    t.toLowerCase(),
  );
  const langs = [...new Set([...deckLangs, ...aliasTargets])].filter(
    (l) => l in bundledLanguages,
  );

  const highlighter = await createHighlighter({
    themes: sources.map(({ name, custom }) =>
      custom ? (custom as unknown as ThemeRegistrationAny) : name,
    ),
    langs: [...langs, ...(grammars as unknown as LanguageRegistration[])],
    engine: createJavaScriptRegexEngine(),
  });
  return makeHighlighter(highlighter, resolved, deckLangs, options.aliases);
}
