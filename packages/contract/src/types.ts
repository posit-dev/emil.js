/**
 * Frontmatter types, kept in lockstep with the JSON Schemas in `schemas/`.
 * The schemas are the machine-checkable source of truth; these interfaces are
 * the ergonomic TypeScript view renderers program against (DESIGN 5.3).
 */

export type Dir = 'ltr' | 'rtl';

/** CSS `writing-mode` values the contract exposes (issue #81). */
export type WritingMode = 'horizontal-tb' | 'vertical-rl' | 'vertical-lr';

/** Auto-advance: false = off, number = per-slide seconds, true = theme default. */
export type Autoplay = boolean | number;

/**
 * A block's absolute placement on the slide canvas, in canvas-relative
 * percentages (0-100), plus an optional rotation in degrees, an optional
 * opacity (0-1), an optional mirror flip, and an optional image crop. Each
 * axis is independently optional: an omitted axis keeps the block's normal
 * in-flow position/size (or unrotated orientation, full opacity, unflipped
 * mirroring, or an uncropped image) on that axis. Authored inline on the
 * block itself via `left`/`top`/`width`/`height`/`rotate`/`opacity`/`flip`/
 * `crop` attributes (SPEC A13); this is the parsed, short-field-name
 * representation renderers and the editor program against.
 */
export interface ElementPosition {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  r?: number;
  o?: number;
  f?: 'horizontal' | 'vertical' | 'both';
  /**
   * An image's crop rectangle (issue #209), as inset percentages (0-100) from
   * each of the image's own rendered edges -- `l`+`r` and `t`+`b` must each be
   * below 100 (some region must stay visible). Resolved at render time into a
   * `transform: scale(...)` pivoting around the kept region's own center,
   * never into a re-encoded image file (SPEC A13).
   */
  c?: { l: number; t: number; r: number; b: number };
}

/** Per-slide configuration (per-slide frontmatter, or document `defaults`). */
export interface SlideConfig {
  /** Individual style classes. Authored as a string or list; normalized to a list by the parser. */
  class?: string | string[];
  /**
   * Named, theme-defined slide treatment(s). Authored as a string or list
   * (mirroring `class`); normalized to a list by the parser and emitted as a
   * single space-separated `data-variant` attribute. The library bundles no
   * variant vocabulary: what a name means is supplied entirely by the active
   * theme's CSS (`[data-variant~="…"]`).
   */
  variant?: string | string[];
  /** Per-slide background as a verbatim CSS value; emitted as the `--slide-bg` custom property (SPEC A3). */
  background?: string;
  /**
   * Where the `background` image's top-left corner sits, as `"X% Y%"` of the
   * slide box (free placement, same mental model as positioned blocks, SPEC
   * A13; not CSS's `(container - image)`-relative percentages). Emitted as the
   * unitless `--slide-bg-x`/`--slide-bg-y` custom properties (SPEC A3).
   */
  'background-position'?: string;
  /** The `background` image's size, as a verbatim CSS `background-size` value (typically `"W% H%"` of the slide box); emitted as `--slide-bg-size` (SPEC A3). */
  'background-size'?: string;
  /** URL of a muted, looping, autoplaying video behind the slide content; emitted as a generated `div.emiljs-bg` (SPEC A37). */
  'background-video'?: string;
  /** `https` URL of a page embedded behind the slide content; emitted as a generated `div.emiljs-bg` (SPEC A37). */
  'background-iframe'?: string;
  /** Per-slide token overrides drawn from the theme vocabulary. Authored as the `style:` key; emitted as `--emiljs-*` custom properties (the underlying tokens). */
  style?: Record<string, unknown>;
  /** BCP-47 language tag for this slide, overriding the deck-level `lang`; emitted as `lang` on the `<section>` (issue #88). */
  lang?: string;
  /** Text direction for this slide, overriding the deck-level `dir`; emitted as `dir` on the `<section>` (issue #88). */
  dir?: Dir;
  /**
   * CSS writing mode for this slide, overriding the deck-level `writing-mode`
   * (issue #81); emitted as the `writing-mode` declaration on the slide's
   * inline style. Unlike `lang`/`dir`, this is a real CSS property (not an
   * HTML attribute), so it flows through the slide's `style=` entries rather
   * than a plain attribute.
   */
  'writing-mode'?: WritingMode;
  /** Footer text for this slide, or `false` to hide the whole footer/date/slide-number block (issue #78, SPEC A24). Usually set once via document `defaults`. */
  footer?: string | false;
  /** Date text for this slide's footer block; `"auto"` resolves to today's date at render time, `false` hides just the date (issue #78, SPEC A24). */
  date?: string | false;
  /** Show a visible "N / M" slide-number span in the footer block (issue #78, SPEC A24), independent of the always-emitted `aria-label` (SPEC A7). */
  'slide-number'?: boolean;
  /** Names this slide as a layout skeleton when the deck is resolved as a theme's `*.template.md` (SPEC A27, issue #271). Inert: never emitted onto the DOM, read only by picker tooling. */
  'layout-name'?: string;
  /** Marks the whole slide as locked against accidental editing (issue #172, SPEC A32). Editor-only and inert: never emitted onto the DOM. */
  locked?: boolean;
  /** Hides the whole slide from deck mode, print and scroll output while keeping it in the source (issue #173, SPEC A33). Emitted as `data-emiljs-hidden="true"`; per-slide only, never cascaded from `defaults`. */
  hidden?: boolean;
  /** Logo image path/URL for this slide, or `false` to hide it (issue #189, SPEC A30). Usually set once via document `defaults`; resolved the same way as any other image `src` (deck-relative path, or the `theme:` scheme, SPEC A28). */
  logo?: string | false;
  /** Accessible-name text for this slide's logo image (issue #189, SPEC A30). Optional: unset emits `alt=""` (decorative) rather than requiring authored alt text. */
  'logo-alt'?: string;
}

/** CSS `font-display` values accepted on a font declaration (SPEC A31). */
export type FontDisplay = 'auto' | 'block' | 'swap' | 'fallback' | 'optional';

/**
 * One self-hosted font family declaration (issue #227, SPEC A31): a `family`
 * name backed by one or more `.woff2` files in the deck folder (or the active
 * theme's assets via `theme:`). Compiles to a CSS `@font-face` rule; the author
 * still references the family from the ordinary `--emiljs-*-font-family`
 * tokens, so this registers the font without touching the token bridge.
 */
export interface FontFileDeclaration {
  /** The CSS family name the font is registered under. */
  family: string;
  /** One `.woff2` file, or several (tried in order), relative to the deck folder or `theme:<ref>`. */
  src: string | string[];
  /** A single weight (`700`) or a variable-font range (`'400 900'`). Defaults to `400`. */
  weight?: number | string;
  style?: 'normal' | 'italic';
  /** CSS `font-display`; defaults to `swap`. */
  display?: FontDisplay;
  provider?: undefined;
}

/**
 * A family served by a web-font provider (issue #227, SPEC A31): the provider's
 * stylesheet is linked in the document head. The CLI can instead download the
 * files at build time (opt-in `--fetch-fonts`) so exports work offline.
 */
export interface FontProviderDeclaration {
  /** The family name as the provider knows it (`Inter`, `Open Sans`). */
  family: string;
  /** Only Google Fonts for now. */
  provider: 'google';
  /** Weights to request; defaults to `[400]`. */
  weights?: number[];
  /** `italic` requests the italic faces instead of the upright ones. */
  style?: 'normal' | 'italic';
  /** CSS `font-display`; defaults to `swap`. */
  display?: FontDisplay;
  src?: undefined;
}

export type FontDeclaration = FontFileDeclaration | FontProviderDeclaration;

/** Document-wide configuration (top-of-deck frontmatter). */
export interface DocumentConfig {
  title?: string;
  /**
   * Document-only: selects the whole theme; a per-slide block cannot swap it.
   * A single source or a list layered in cascade order (last wins). Each source
   * is a bundled name, a local `.css` path, or an npm package specifier.
   */
  theme?: string | string[];
  lang?: string;
  dir?: Dir;
  /** Base CSS writing mode for the deck; emitted as `writing-mode` on the container (issue #81). */
  'writing-mode'?: WritingMode;
  autoplay?: Autoplay;
  'self-contained'?: boolean;
  /** Canvas aspect ratio (width/height); emitted as `--emiljs-aspect` on the container. */
  aspect?: number;
  /** Generate + link a social card from one slide: `auto`/`true` (slide 1), `slide-N`, or a number. */
  ogImage?: boolean | number | string;
  /** Highlight fenced code with Shiki at build time (issue #23, SPEC A20). On by default for tools that resolve it: `false` opts out. A build-tool option; core ships no highlighter. */
  shiki?: boolean;
  /** The Shiki color theme: a name (default `github-light`, or `github-dark` under `theme: dark`), or a path to a VS Code theme `.json` file relative to the deck. */
  'shiki-style'?: string;
  /** Extra Shiki languages as TextMate grammar JSON files, by path relative to the deck; an object sets the `name` and `aliases` fences use. */
  'shiki-langs'?: Array<
    string | { path: string; name?: string; aliases?: string[] }
  >;
  /** Fence names that highlight as another language, such as `rmd: markdown`. */
  'shiki-aliases'?: Record<string, string>;
  /**
   * Extensions this deck turns on (SPEC A47), in resolution order: a bare name, a
   * path, or an object with `name` or `src` plus `options`. Document-only.
   */
  extensions?: Array<
    | string
    | {
        name?: string;
        src?: string;
        options?: Record<string, unknown>;
        enabled?: boolean;
      }
  >;
  /** Default appearance for every callout (SPEC A39); a callout's own `appearance` wins. */
  'callout-appearance'?: 'default' | 'simple' | 'minimal';
  /** `false` hides the icon on every callout (SPEC A39); a callout's own `icon` wins. */
  'callout-icon'?: boolean;
  /** `false` strips every `::: notes` block from the emitted deck (SPEC A42). */
  notes?: boolean;
  /** `true` shows speaker notes on the slide, in every mode including print (SPEC A42). */
  'show-notes'?: boolean;
  /** Document-scope token overrides; emitted as `--emiljs-*` custom properties on the container. */
  style?: Record<string, unknown>;
  /** Self-hosted font families, compiled to `@font-face` rules (issue #227, SPEC A31). Document-only: `@font-face` is document-global. */
  fonts?: FontDeclaration[];
  /** Per-slide keys applied to every slide unless overridden. */
  defaults?: SlideConfig;
  /**
   * The bundled, theme-independent class vocabulary (issue #74). CLI-only;
   * always injected unless explicitly opted out with `false`.
   */
  vocabulary?: boolean;
}

/** The three render modes, all served by one DOM (DESIGN 5.2). */
export type Mode = 'scroll' | 'deck' | 'print';
