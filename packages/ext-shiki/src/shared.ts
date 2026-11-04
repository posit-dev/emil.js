/**
 * What the full and the embedded entries share: the stylesheet, fence scanning,
 * and the `highlightCode` hook built over any Shiki highlighter.
 */
import { defineExtension } from '@emiljs/extension';
import type { Extension } from '@emiljs/extension';

/** The light Shiki theme a deck gets by default, and the single-theme default. */
export const DEFAULT_THEME = 'github-light';
/** The dark Shiki theme a deck gets by default. */
export const DEFAULT_DARK_THEME = 'github-dark';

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
  /**
   * One Shiki theme name for every slide. Setting `theme` or `customTheme`
   * (without `themes` or `customThemes`) renders a block in that one theme,
   * whatever the slide's `color-scheme`. Ignored when `customTheme` is set.
   */
  theme?: string;
  /** One theme the deck brings, registered under its own `name`. */
  customTheme?: ShikiTheme;
  /**
   * A light and a dark Shiki theme. Both are rendered, as CSS variables on
   * each token, and the slide's `color-scheme` picks one. Either defaults to
   * `github-light` and `github-dark`. Wins over `theme`.
   */
  themes?: { light?: string; dark?: string };
  /** Themes the deck brings for the light and dark side, registered under their own `name`. */
  customThemes?: { light?: ShikiTheme; dark?: ShikiTheme };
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

/** How the highlighter renders a block: in one theme, or in a light and a dark one. */
export type ResolvedThemes =
  | { kind: 'single'; theme: string }
  | { kind: 'dual'; light: string; dark: string };

/** A theme to load: a bundled one by name, or one the deck brings. */
export interface ThemeSource {
  name: string;
  custom?: ShikiTheme;
  /** The option it came from, for an error message. */
  option: string;
}

/**
 * Which themes the options ask for, and what to load for them. A deck that
 * sets `theme` or `customTheme` and no `themes` gets that one theme on every
 * slide (a deck's own choice, unchanged). Anything else renders in a light and
 * a dark theme (`github-light` and `github-dark` unless `themes` says
 * otherwise), so a block follows the slide's `color-scheme`.
 */
export function resolveThemes(options: ShikiHighlighterOptions): {
  resolved: ResolvedThemes;
  sources: ThemeSource[];
} {
  const dual = options.themes ?? options.customThemes;
  if (!dual && (options.theme || options.customTheme)) {
    const custom = options.customTheme;
    const name = custom?.name ?? (options.theme as string);
    return {
      resolved: { kind: 'single', theme: name },
      sources: [{ name, custom, option: 'style' }],
    };
  }
  const light = options.customThemes?.light;
  const dark = options.customThemes?.dark;
  const lightName = light?.name ?? options.themes?.light ?? DEFAULT_THEME;
  const darkName = dark?.name ?? options.themes?.dark ?? DEFAULT_DARK_THEME;
  return {
    resolved: { kind: 'dual', light: lightName, dark: darkName },
    sources: [
      { name: lightName, custom: light, option: 'themes.light' },
      { name: darkName, custom: dark, option: 'themes.dark' },
    ],
  };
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
 *
 * A block in two themes (`pre.shiki-themes`) carries both palettes as CSS
 * variables (`--shiki-light`, `--shiki-dark`, and `-bg` on the `<pre>`), and
 * `light-dark()` picks one by the element's `color-scheme`, which a slide
 * inherits from the theme or sets itself (a dark variant sets
 * `color-scheme: dark`). On the untrusted path the `<pre>`'s own `style` is
 * stripped, so each variable falls back: the text to the inherited color and
 * the background to the theme's code background. Only the colors follow the
 * scheme (`light-dark()` is for colors); italic, weight and underline come
 * from the light theme.
 */
export const SHIKI_CSS = `.emiljs .slide pre.shiki {
  border: 1px solid color-mix(in srgb, currentColor 18%, transparent);
}
.emiljs .slide pre.shiki code {
  background: none;
}
.emiljs .slide pre.shiki-themes,
.emiljs .slide pre.shiki-themes span {
  color: light-dark(
    var(--shiki-light, currentColor),
    var(--shiki-dark, currentColor)
  );
  font-style: var(--shiki-light-font-style, inherit);
  font-weight: var(--shiki-light-font-weight, inherit);
  text-decoration: var(--shiki-light-text-decoration, inherit);
}
.emiljs .slide pre.shiki-themes {
  background-color: light-dark(
    var(--shiki-light-bg, var(--emiljs-code-bg)),
    var(--shiki-dark-bg, var(--emiljs-code-bg))
  );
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
        'One Shiki color theme for every slide: a theme name such as `github-dark`, or a path (a value with a path separator or a `.json` suffix) to a VS Code theme JSON file, relative to the deck. Setting it turns off the light and dark pairing, so the block keeps this theme on a dark slide too. Without `style` or `themes`, a block follows the slide: `github-light` on a light slide and `github-dark` on a dark one.',
    },
    themes: {
      type: 'object',
      additionalProperties: false,
      description:
        "A light and a dark Shiki theme. Both are rendered, and the slide's `color-scheme` picks one, so a block is right on a light slide and on a dark variant. Each is a theme name or a path to a VS Code theme JSON file, and defaults to `github-light` and `github-dark`. Wins over `style`.",
      properties: {
        light: { type: 'string' },
        dark: { type: 'string' },
      },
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
  codeToHtml(
    code: string,
    options: { lang: string } & (
      | { theme: string }
      | { themes: { light: string; dark: string }; defaultColor: false }
    ),
  ): string;
  getLoadedLanguages(): string[];
}

/**
 * Builds the sync `highlightCode` hook over a ready highlighter, and the list
 * of the deck's fence languages it cannot highlight.
 */
export function makeHighlighter(
  highlighter: HighlighterLike,
  themes: ResolvedThemes,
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
      return themes.kind === 'single'
        ? highlighter.codeToHtml(code, { lang: id, theme: themes.theme })
        : highlighter.codeToHtml(code, {
            lang: id,
            themes: { light: themes.light, dark: themes.dark },
            defaultColor: false,
          });
    },
    css: SHIKI_CSS,
    unavailable: deckLangs.filter((l) => !resolve(l) && !PLAIN_LANGS.has(l)),
    brokenAliases,
  };
}
