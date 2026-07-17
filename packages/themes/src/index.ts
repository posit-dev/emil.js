/**
 * `@emiljs/themes` — the theme system that layers on the `@emiljs/core`
 * authoring contract (DESIGN 5.6). It owns:
 *
 * - the token cascade *vocabulary* (the `style:` key names, resolved to
 *   `--emiljs-*` custom properties that core already emits),
 * - the bundled themes (token values + rules),
 * - the bundled class vocabulary (location / edge-clipping / image-fit helpers),
 * - the SCSS <-> YAML <-> CSS-var 1:1 bridge, and
 * - theme-aware JSON Schema generation for editor autocomplete.
 *
 * Dependency direction: themes depends on `@emiljs/core` for *types only*
 * (`import type`); core supplies token *names*, themes supplies *values*. Core
 * never imports themes.
 *
 * This is the Stage 2 Phase 2 scaffold. The cascade vocabulary, class CSS,
 * SCSS bridge, schema generation, and bundled themes land in Phases 3-5.
 */

/** Package identity marker; replaced by the real API surface in later phases. */
export const THEMES_PACKAGE = '@emiljs/themes' as const;
