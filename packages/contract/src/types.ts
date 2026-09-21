/**
 * Frontmatter types, kept in lockstep with the JSON Schemas in `schemas/`.
 * The schemas are the machine-checkable source of truth; these interfaces are
 * the ergonomic TypeScript view renderers program against (DESIGN 5.3).
 */

export type Dir = 'ltr' | 'rtl';

/** Auto-advance: false = off, number = per-slide seconds, true = theme default. */
export type Autoplay = boolean | number;

/**
 * A block's absolute placement on the slide canvas, in canvas-relative
 * percentages (0-100). Each axis is independently optional: an omitted axis
 * keeps the block's normal in-flow position/size on that axis (SPEC A13).
 */
export interface ElementPosition {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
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
  /** Per-slide token overrides drawn from the theme vocabulary. Authored as the `style:` key; emitted as `--emiljs-*` custom properties (the underlying tokens). */
  style?: Record<string, unknown>;
  /**
   * Absolute placement overrides for the slide's top-level blocks, keyed by
   * block anchor (SPEC A12, `b0`/`b1`/…). Authored as the `positions:` key;
   * emitted as `--emiljs-pos-*` custom properties on the anchored block
   * (SPEC A13). Only anchors present in the map are absolutely placed; all
   * others keep normal in-flow layout.
   */
  positions?: Record<string, ElementPosition>;
}

/** Document-wide configuration (top-of-deck frontmatter). */
export interface DocumentConfig {
  title?: string;
  /**
   * Document-only: selects the whole theme; a per-slide block cannot swap it.
   * A single source or a list layered in cascade order (last wins). Each source
   * is a bundled name, a local `.scss`/`.css` path, or an npm package specifier.
   */
  theme?: string | string[];
  lang?: string;
  dir?: Dir;
  autoplay?: Autoplay;
  'self-contained'?: boolean;
  /** Canvas aspect ratio (width/height); emitted as `--emiljs-aspect` on the container. */
  aspect?: number;
  /** Generate + link a social card from one slide: `auto`/`true` (slide 1), `slide-N`, or a number. */
  ogImage?: boolean | number | string;
  /** Document-scope token overrides; emitted as `--emiljs-*` custom properties on the container. */
  style?: Record<string, unknown>;
  /** Per-slide keys applied to every slide unless overridden. */
  defaults?: SlideConfig;
}

/** The three render modes, all served by one DOM (DESIGN 5.2). */
export type Mode = 'scroll' | 'deck' | 'print';
