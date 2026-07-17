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
 */

/** Stability tier for a token name (README documents the contract each carries). */
export type Tier = 'stable' | 'unstable';

export interface TokenDef {
  /** Bare stem: the `style:` YAML key, the SCSS `$emiljs-<name>`, and the CSS `--emiljs-<name>`. */
  name: string;
  group: 'color' | 'typography' | 'spacing';
  tier: Tier;
}

export const TOKEN_DEFS: readonly TokenDef[] = [
  // Color
  { name: 'bg', group: 'color', tier: 'stable' },
  { name: 'fg', group: 'color', tier: 'stable' },
  { name: 'accent', group: 'color', tier: 'stable' },
  { name: 'muted', group: 'color', tier: 'stable' },
  { name: 'link', group: 'color', tier: 'stable' },
  { name: 'header-color', group: 'color', tier: 'stable' },
  { name: 'code-bg', group: 'color', tier: 'unstable' },
  { name: 'margin-bg', group: 'color', tier: 'unstable' },
  // Typography
  { name: 'font-family', group: 'typography', tier: 'stable' },
  { name: 'header-font-family', group: 'typography', tier: 'stable' },
  { name: 'mono-font-family', group: 'typography', tier: 'stable' },
  { name: 'font-size', group: 'typography', tier: 'stable' },
  { name: 'line-height', group: 'typography', tier: 'stable' },
  { name: 'scale-ratio', group: 'typography', tier: 'unstable' },
  { name: 'header-weight', group: 'typography', tier: 'unstable' },
  // Spacing / shape
  { name: 'padding', group: 'spacing', tier: 'stable' },
  { name: 'gap', group: 'spacing', tier: 'stable' },
  { name: 'radius', group: 'spacing', tier: 'unstable' },
] as const;

/** The `style:` token names (bare stems), in registry order. */
export const TOKENS: readonly string[] = TOKEN_DEFS.map((t) => t.name);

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
] as const;
