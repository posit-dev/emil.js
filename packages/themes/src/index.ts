/**
 * `@emiljs/themes` — the theme system that layers on the `@emiljs/core`
 * authoring contract (DESIGN 5.6). It owns:
 *
 * - the token cascade *vocabulary* (the `style:` key names, resolved to
 *   `--emiljs-*` custom properties that core already emits),
 * - the CSS <-> YAML 1:1 bridge (plain-CSS theme files authored directly
 *   against the token registry in `tokens.ts`, no build-time compile step),
 * - theme-aware JSON Schema generation for editor autocomplete (`schema.ts`),
 * - the bundled class vocabulary (`vocabulary.css`, Phase 3), and
 * - the bundled themes (token values + rules; default here, more in Phase 5).
 *
 * Dependency direction: themes depends on `@emiljs/core` for *types only*
 * (`import type`); core supplies token *names*, themes supplies *values*. Core
 * never imports themes.
 */

export { generateThemeSchema } from './schema.js';
export type { ThemeVocabulary } from './schema.js';
export {
  TOKEN_DEFS,
  TOKENS,
  CLASSES,
  BUNDLED_THEMES,
  fallbackChain,
} from './tokens.js';
export type { TokenDef, Tier } from './tokens.js';
