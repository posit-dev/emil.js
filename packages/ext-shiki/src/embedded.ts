/**
 * The fixed, synchronous Shiki highlighter for the single-file embedded build
 * (`@emiljs/cli`'s `emiljs-build.mjs`, which quarto-cli vendors). The full
 * entry loads any of Shiki's ~700 grammars on demand; a single-file bundle
 * cannot, so this one carries a curated set (about 0.9 MB minified) and the
 * grammars are statically imported, which also makes creation synchronous.
 *
 * A fence language outside the set renders as a plain block and is reported in
 * `unavailable`; a deck can still bring its own grammar (planned `shiki-langs`).
 * Output is identical to the full entry's for the languages and themes both
 * have, since the same Shiki core and JavaScript regex engine do the work.
 */
import { createHighlighterCoreSync } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import bash from 'shiki/langs/bash.mjs';
import css from 'shiki/langs/css.mjs';
import diff from 'shiki/langs/diff.mjs';
import html from 'shiki/langs/html.mjs';
import javascript from 'shiki/langs/javascript.mjs';
import json from 'shiki/langs/json.mjs';
import markdown from 'shiki/langs/markdown.mjs';
import python from 'shiki/langs/python.mjs';
import r from 'shiki/langs/r.mjs';
import sql from 'shiki/langs/sql.mjs';
import toml from 'shiki/langs/toml.mjs';
import typescript from 'shiki/langs/typescript.mjs';
import xml from 'shiki/langs/xml.mjs';
import yaml from 'shiki/langs/yaml.mjs';
import githubDark from 'shiki/themes/github-dark.mjs';
import githubLight from 'shiki/themes/github-light.mjs';
import type { LanguageRegistration, ThemeRegistrationAny } from 'shiki/core';
import {
  makeHighlighter,
  resolveThemes,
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

/** The languages in the embedded build (each also answers to its aliases, such as `js` or `yml`). */
export const EMBEDDED_LANGUAGES = [
  'bash',
  'css',
  'diff',
  'html',
  'javascript',
  'json',
  'markdown',
  'python',
  'r',
  'sql',
  'toml',
  'typescript',
  'xml',
  'yaml',
] as const;

const THEMES = { 'github-light': githubLight, 'github-dark': githubDark };

/** The themes in the embedded build. */
export const EMBEDDED_THEMES = Object.keys(THEMES);

export function createEmbeddedHighlighter(
  options: ShikiHighlighterOptions = {},
): ShikiHighlighter {
  const { resolved, sources } = resolveThemes(options);
  for (const { name, custom, option } of sources) {
    if (!custom && !(name in THEMES)) {
      throw new Error(
        `shiki option \`${option}\`: "${name}" is not available in the embedded build ` +
          `(available: ${EMBEDDED_THEMES.join(', ')}; or a path to a theme .json file)`,
      );
    }
  }
  const highlighter = createHighlighterCoreSync({
    themes: sources.map(({ name, custom }) =>
      custom
        ? (custom as unknown as ThemeRegistrationAny)
        : THEMES[name as keyof typeof THEMES],
    ),
    langs: [
      bash,
      css,
      diff,
      html,
      javascript,
      json,
      markdown,
      python,
      r,
      sql,
      toml,
      typescript,
      xml,
      yaml,
      ...((options.grammars ?? []) as unknown as LanguageRegistration[]),
    ],
    engine: createJavaScriptRegexEngine(),
  });
  return makeHighlighter(
    highlighter,
    resolved,
    options.langs ?? [],
    options.aliases,
  );
}
