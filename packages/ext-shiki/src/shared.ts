/**
 * What the full and the embedded entries share: the stylesheet, fence scanning,
 * and the `highlightCode` hook built over any Shiki highlighter.
 */
import { defineExtension } from '@emiljs/extension';
import type { Extension } from '@emiljs/extension';

export const DEFAULT_THEME = 'github-light';

/**
 * A TextMate grammar as JSON (the shape VS Code extensions and the
 * `tm-grammars` package ship), with the name (and optional aliases) its fences
 * use. Shiki needs `name` and `scopeName`.
 */
export interface ShikiGrammar {
  name: string;
  scopeName: string;
  aliases?: string[];
  [key: string]: unknown;
}

/**
 * A VS Code color theme as JSON (the shape `shiki-style: theme.json` reads).
 * Shiki needs a `name`, which a loader fills in from the file name when the
 * file has none.
 */
export interface ShikiTheme {
  name: string;
  [key: string]: unknown;
}

export interface ShikiHighlighterOptions {
  /** A Shiki theme name (default `github-light`). Ignored when `customTheme` is set. */
  theme?: string;
  /** A theme the deck brings, registered under its own `name`. */
  customTheme?: ShikiTheme;
  /** Languages to load, by Shiki id or alias; see `fenceLanguages` to collect a deck's. */
  langs?: readonly string[];
  /** Grammars the deck brings, registered next to the bundled languages. */
  grammars?: readonly ShikiGrammar[];
  /** Fence name to language: `{ rmd: 'markdown' }` highlights `rmd` fences as markdown. */
  aliases?: Readonly<Record<string, string>>;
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
  /** Aliases whose target language is not loaded, as `alias -> target`; they are ignored. */
  brokenAliases: string[];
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

/**
 * JSON Schema for the options a deck gives the `shiki` extension
 * (`extensions: [{ name: shiki, options: { style, langs, aliases } }]`). The
 * names are the former `shiki-style`, `shiki-langs` and `shiki-aliases` keys
 * without the prefix.
 */
export const SHIKI_OPTIONS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    style: {
      type: 'string',
      description:
        'The Shiki color theme: a theme name such as `github-dark` (default `github-light`), or a path (a value with a path separator or a `.json` suffix) to a VS Code theme JSON file, relative to the deck.',
    },
    langs: {
      type: 'array',
      description:
        "Extra languages for fenced code, as TextMate grammar JSON files by path relative to the deck. A string is the path; an object adds the language `name` and `aliases` the fences use when the grammar's own are not wanted.",
      items: {
        anyOf: [
          { type: 'string' },
          {
            type: 'object',
            required: ['path'],
            additionalProperties: false,
            properties: {
              path: { type: 'string' },
              name: { type: 'string' },
              aliases: { type: 'array', items: { type: 'string' } },
            },
          },
        ],
      },
    },
    aliases: {
      type: 'object',
      description:
        'Fence names that highlight as another language, for example `rmd: markdown`. The target must be a bundled or `langs` language.',
      additionalProperties: { type: 'string' },
    },
  },
} as const;

/**
 * The `shiki` extension over a ready highlighter: its sync `highlightCode`
 * and the stylesheet that goes with it. The async setup (loading grammars) and
 * reading the deck's `options` is the host's job, because it touches the
 * filesystem; the extension itself is isomorphic.
 */
export function shikiExtension(highlighter: ShikiHighlighter): Extension {
  return defineExtension({
    name: 'shiki',
    apiVersion: 1,
    optionsSchema: SHIKI_OPTIONS_SCHEMA as unknown as Record<string, unknown>,
    css: highlighter.css,
    build: {
      highlightCode: (code, lang) => highlighter.highlightCode(code, lang),
    },
  });
}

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
  aliases: Readonly<Record<string, string>> = {},
): ShikiHighlighter {
  const loaded = new Set(highlighter.getLoadedLanguages());
  const alias = new Map<string, string>();
  const brokenAliases: string[] = [];
  for (const [from, to] of Object.entries(aliases)) {
    const target = to.toLowerCase();
    if (loaded.has(target)) alias.set(from.toLowerCase(), target);
    else brokenAliases.push(`${from} -> ${to}`);
  }
  // A fence name resolves through the aliases first, then must be loaded.
  const resolve = (name: string): string | undefined => {
    const id = alias.get(name) ?? name;
    return loaded.has(id) ? id : undefined;
  };
  return {
    highlightCode: (code, lang) => {
      const name = lang.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
      const id = name ? resolve(name) : undefined;
      if (!id) return undefined;
      return highlighter.codeToHtml(code, { lang: id, theme });
    },
    css: SHIKI_CSS,
    unavailable: deckLangs.filter((l) => !resolve(l) && !PLAIN_LANGS.has(l)),
    brokenAliases,
  };
}
