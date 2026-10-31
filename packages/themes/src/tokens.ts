/**
 * The token vocabulary registry: the single source of truth for the `style:`
 * key set (DESIGN 5.6). Schema generation (`schema.ts`) and the divergence lint
 * (`test/bridge.test.ts`) both read this, and the bundled themes' SCSS token
 * map is checked against it, so the three surfaces of the 1:1 bridge cannot
 * drift: a `style:` key `bg` <-> SCSS `$emiljs-bg` <-> CSS `--emiljs-bg`.
 *
 * Only the overridable *style* vocabulary lives here. `aspect` is a document
 * key (not a `style:` token) and `basis` is reserved (not overridable), so
 * neither appears.
 *
 * Grain: names are always hyphenated stems (`header-color`, `h2-color`) — the
 * token name is exactly the `--emiljs-<name>` CSS stem, no other spelling. An
 * element-scoped token carries a `fallback` to the more general token it falls
 * through to, so the theme's `var()` chains (specific -> general -> root) follow
 * this graph.
 */

/** Stability tier for a token name (README documents the contract each carries). */
export type Tier = 'stable' | 'unstable';

export interface TokenDef {
  /** Hyphenated stem: the `style:` YAML key, SCSS `$emiljs-<name>`, and CSS `--emiljs-<name>`. */
  name: string;
  group: 'color' | 'typography' | 'spacing';
  tier: Tier;
  /** More general token this one falls through to when unset (chain parent). */
  fallback?: string;
}

export const TOKEN_DEFS: readonly TokenDef[] = [
  // Color
  { name: 'bg', group: 'color', tier: 'stable' },
  { name: 'bg-image', group: 'color', tier: 'unstable' },
  { name: 'fg', group: 'color', tier: 'stable' },
  { name: 'accent', group: 'color', tier: 'stable' },
  { name: 'muted', group: 'color', tier: 'stable' },
  { name: 'link', group: 'color', tier: 'stable', fallback: 'fg' },
  { name: 'header-color', group: 'color', tier: 'stable', fallback: 'fg' },
  { name: 'code-bg', group: 'color', tier: 'unstable' },
  { name: 'margin-bg', group: 'color', tier: 'unstable' },
  // Color — element-scoped headings (fall through to header-color -> fg)
  {
    name: 'h1-color',
    group: 'color',
    tier: 'unstable',
    fallback: 'header-color',
  },
  {
    name: 'h2-color',
    group: 'color',
    tier: 'unstable',
    fallback: 'header-color',
  },
  {
    name: 'h3-color',
    group: 'color',
    tier: 'unstable',
    fallback: 'header-color',
  },
  {
    name: 'h4-color',
    group: 'color',
    tier: 'unstable',
    fallback: 'header-color',
  },
  {
    name: 'h5-color',
    group: 'color',
    tier: 'unstable',
    fallback: 'header-color',
  },
  {
    name: 'h6-color',
    group: 'color',
    tier: 'unstable',
    fallback: 'header-color',
  },
  // Color — content-role vocabulary (Grammar of Slides, phase 1). `title`
  // falls through the same chain as the headings above (-> header-color ->
  // fg); `quote` gets its own branch straight to `fg` (a quote is a
  // statement, not muted); the rest fall through `muted`.
  {
    name: 'title-color',
    group: 'color',
    tier: 'unstable',
    fallback: 'header-color',
  },
  { name: 'quote-color', group: 'color', tier: 'unstable', fallback: 'fg' },
  {
    name: 'subtitle-color',
    group: 'color',
    tier: 'unstable',
    fallback: 'muted',
  },
  {
    name: 'attribution-color',
    group: 'color',
    tier: 'unstable',
    fallback: 'muted',
  },
  // Footer/date/slide-number chrome (issue #78, SPEC A24).
  {
    name: 'footer-color',
    group: 'color',
    tier: 'unstable',
    fallback: 'muted',
  },
  // Image captions (SPEC A29, issue #85).
  {
    name: 'caption-color',
    group: 'color',
    tier: 'unstable',
    fallback: 'muted',
  },
  // Typography
  { name: 'font-family', group: 'typography', tier: 'stable' },
  { name: 'header-font-family', group: 'typography', tier: 'stable' },
  { name: 'mono-font-family', group: 'typography', tier: 'stable' },
  { name: 'font-size', group: 'typography', tier: 'stable' },
  { name: 'line-height', group: 'typography', tier: 'stable' },
  { name: 'scale-ratio', group: 'typography', tier: 'unstable' },
  { name: 'header-weight', group: 'typography', tier: 'unstable' },
  {
    name: 'title-font-family',
    group: 'typography',
    tier: 'unstable',
    fallback: 'header-font-family',
  },
  {
    name: 'quote-font-family',
    group: 'typography',
    tier: 'unstable',
    fallback: 'font-family',
  },
  // Spacing / shape
  { name: 'padding', group: 'spacing', tier: 'stable' },
  { name: 'gap', group: 'spacing', tier: 'stable' },
  { name: 'radius', group: 'spacing', tier: 'unstable' },
  // Logo chrome (issue #189, SPEC A30).
  { name: 'logo-size', group: 'spacing', tier: 'unstable' },
] as const;

/** The `style:` token names (hyphenated stems, == their `--emiljs-<name>` CSS stem), in registry order. */
export const TOKENS: readonly string[] = TOKEN_DEFS.map((t) => t.name);

/**
 * Core-owned `--emiljs-*` properties a theme may legitimately *read* (e.g. to
 * keep a proportional formula tracking the fixed canvas size) but must never
 * *assign* — they aren't `style:` tokens (see the file-level doc comment).
 * The divergence lint's "consumed" check allows these in addition to TOKENS;
 * its "assigned" check does not, so a theme can never shadow core's values.
 */
export const RESERVED_VARS: readonly string[] = ['basis', 'aspect'];

/**
 * The fallback chain for a token, most-specific first: `[self, parent, ...root]`.
 * A theme reads this to emit `var(--emiljs-self, var(--emiljs-parent, ...))`, so
 * a specific override wins and otherwise falls through to the general token.
 */
export function fallbackChain(name: string): string[] {
  const byName = new Map(TOKEN_DEFS.map((t) => [t.name, t]));
  const chain: string[] = [];
  let cur: string | undefined = name;
  while (cur && !chain.includes(cur)) {
    chain.push(cur);
    cur = byName.get(cur)?.fallback;
  }
  return chain;
}

/**
 * The bundled, theme-independent class vocabulary (Phase 3 `vocabulary.css`).
 * Enumerated here so the theme-aware schema can offer them for autocomplete.
 */
export const CLASSES: readonly string[] = [
  // Location grid
  'top-left',
  'top',
  'top-right',
  'left',
  'center',
  'right',
  'bottom-left',
  'bottom',
  'bottom-right',
  // Edge behavior
  'pin-slide',
  'bleed-top',
  'bleed-right',
  'bleed-bottom',
  'bleed-left',
  'full-bleed',
  'allow-overflow',
  // Image fit
  'fit-cover',
  'fit-contain',
  'fit-slide',
  // Columns / rows (issue #79)
  'columns',
  'column',
  'rows',
  'row',
  // Callouts (issue #266)
  'callout-note',
  'callout-tip',
  'callout-warning',
  'callout-caution',
  'callout-important',
  // Asides (issue #265)
  'aside',
  // Step effects (SPEC A44): CSS keyed to the step state, so no script
  'fade',
  'highlight-current',
] as const;

/**
 * The bundled theme names, selectable via a bare document `theme:` word. These
 * are the reserved set the CLI resolves to `@emiljs/themes/themes/<name>.css`
 * and that schema generation offers as `theme` autocomplete (Phase 6). A bare
 * word always wins as a bundled name (never a same-named npm package).
 */
export const BUNDLED_THEMES = ['default', 'dark', 'editorial'] as const;

/**
 * The bundled, theme-independent layout-variant starter set (Grammar of
 * Slides phase 2; resolves issue #28). Named layout shapes, not a closed
 * vocabulary a theme must reimplement: `[data-variant~="…"]` structural CSS
 * for these lives in `base/rules.css` alongside the content-role rules it
 * builds on, so every theme gets the same shapes for free and only restyles
 * their palette/type through the token cascade, the same "mechanism vs.
 * values" split `BUNDLED_THEMES` already draws. Enumerated here so the
 * theme-aware schema can offer them for autocomplete, same as `CLASSES`.
 */
export const LAYOUT_VARIANTS = [
  'title',
  'section',
  'content',
  'statement',
  'media',
] as const;
