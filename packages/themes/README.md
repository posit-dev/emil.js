# @emiljs/themes

The theme system for emil.js: the token cascade vocabulary, bundled themes, the bundled class vocabulary, the SCSS↔YAML↔CSS-var bridge, and theme-aware JSON Schema generation. It layers on the `@emiljs/core` authoring contract (DESIGN §5.6).

> **Status:** Stage 2. Class vocabulary (Phase 3), the SCSS↔CSS-var bridge, the token registry, and theme-aware schema generation (Phase 4) have landed, with a `default` theme carrying the v0 token values. Full bundled themes + rules are Phase 5; `variant`/`layout` styling is Stage 2b.

## How it fits

Core owns the token *names* and already emits authored `style:` overrides as `--emiljs-*` inline custom properties (see `@emiljs/core`, contract SPEC A11). This package supplies the *values*: theme CSS sets the `--emiljs-*` properties, class helpers style off the fixed bounding box, and the schema generator enumerates the active theme's vocabulary for editor autocomplete. The dependency arrow is one way: themes depends on `@emiljs/core` for **types only**; core never imports themes.

## The 1:1 vocabulary rule

Every theme token has one spelling across three surfaces:

```
style: key (YAML)   SCSS variable       CSS custom property
bg              ↔   $emiljs-bg      ↔   --emiljs-bg
accent          ↔   $emiljs-accent  ↔   --emiljs-accent
header-color    ↔   $emiljs-header-color ↔ --emiljs-header-color
```

The shared stem is the bare `style:` key; the SCSS variable and CSS property both namespace it as `emiljs-<stem>` (identical apart from the sigil). The SCSS variable carries the prefix so it never collides with a theme author's own `$` variables; the YAML key stays the short bare stem because it is scoped under `style:` and schema-validated. A divergence lint (Phase 4) fails the build if the three sets ever stop being derivable from one another.

The bridge is real as of Phase 4: author `$emiljs-*` variables, collect them in a `$emiljs-tokens` map, and `@include emit-tokens(...)` from `_bridge.scss` to emit `--emiljs-*`. The token registry (`src/tokens.ts`) is the single source of truth that schema generation and the divergence lint read.

## Tokens vs. rules

A theme is **tokens + rules** (DESIGN §5.6), and a theme is not restricted to the token vocabulary: it writes arbitrary CSS.

- **Tokens** (`$emiljs-*` → `--emiljs-*`) are the *overridable vocabulary*. They obey the 1:1 rule, are governed by the divergence lint, and are enumerated in the theme-aware schema for autocomplete. This is the contract with authors.
- **Rules** are any other CSS the theme writes: selectors, typography, spacing, decorative styling, and the `variant`/`layout` treatments (Stage 2b). Rules are not restricted, not enumerated, and not overridable via `style:`. A theme freely targets `.emiljs .slide h1`, `[data-variant="inverse"]`, etc.

Two things to know:

1. **Convention (not enforced):** consume tokens via `var()` so author overrides take effect. `h1 { color: var(--emiljs-header-color) }` means `style: { header-color: … }` works; `h1 { color: #333 }` means it silently won't. Tokens are the seam between "author-overridable" and "just theme CSS." A theme may also define private custom properties (e.g. `--x-internal`) that are not registered tokens; those are simply not overridable or enumerated.
2. **One hard limit (DESIGN §5.2):** theme CSS may restyle the canvas and the margin, but it **cannot let content escape the bounding box**. The box is upstream of themes.

The divergence lint (`test/bridge.test.ts`) compiles a bundled theme's SCSS and asserts the `--emiljs-*` properties it emits are exactly the `TOKENS` registry. It therefore does flag a stray `--emiljs-foo` that surfaces in the compiled CSS but is not a registered token, keeping the SCSS, registry, and CSS in lockstep.

## v0 token vocabulary and stability tiers

Tiers: **stable** (third-party themes may rely on these; renames are breaking), **unstable** (may change during v0), **reserved** (not author-overridable via `style:`).

### Color

| `style` key    | CSS property            | Meaning                        | Tier     |
| -------------- | ----------------------- | ------------------------------ | -------- |
| `bg`           | `--emiljs-bg`           | slide background               | stable   |
| `fg`           | `--emiljs-fg`           | body text                      | stable   |
| `accent`       | `--emiljs-accent`       | accent / primary               | stable   |
| `muted`        | `--emiljs-muted`        | secondary / de-emphasized text | stable   |
| `link`         | `--emiljs-link`         | link color                     | stable   |
| `header-color` | `--emiljs-header-color` | heading color                  | stable   |
| `code-bg`      | `--emiljs-code-bg`      | inline/block code background   | unstable |
| `margin-bg`    | `--emiljs-margin-bg`    | letterbox margin around canvas | unstable |

### Typography

| `style` key          | CSS property                  | Meaning                         | Tier     |
| -------------------- | ----------------------------- | ------------------------------- | -------- |
| `font-family`        | `--emiljs-font-family`        | body font stack                 | stable   |
| `header-font-family` | `--emiljs-header-font-family` | heading font stack              | stable   |
| `mono-font-family`   | `--emiljs-mono-font-family`   | code font stack                 | stable   |
| `font-size`          | `--emiljs-font-size`          | base type size (slide-relative) | stable   |
| `line-height`        | `--emiljs-line-height`        | body line height                | stable   |
| `scale-ratio`        | `--emiljs-scale-ratio`        | modular type-scale ratio        | unstable |
| `header-weight`      | `--emiljs-header-weight`      | heading font weight             | unstable |

### Spacing / shape

| `style` key | CSS property       | Meaning                          | Tier     |
| ----------- | ------------------ | -------------------------------- | -------- |
| `padding`   | `--emiljs-padding` | slide inner padding              | stable   |
| `gap`       | `--emiljs-gap`     | block-to-block spacing           | stable   |
| `radius`    | `--emiljs-radius`  | corner radius for boxed elements | unstable |

### Structural

| key      | CSS property      | Meaning                  | Tier                                |
| -------- | ----------------- | ------------------------ | ----------------------------------- |
| `aspect` | `--emiljs-aspect` | canvas aspect ratio      | stable (document key, not `style:`) |
| `basis`  | `--emiljs-basis`  | fixed pixel canvas basis | reserved (not overridable)          |

## Class vocabulary (bundled, theme-independent) — Phase 3

- **Location grid:** `top-left` `top` `top-right` `left` `center` `right` `bottom-left` `bottom` `bottom-right`, plus a `pin-slide` modifier.
- **Edge-clipping:** `full-bleed` `bleed-top` `bleed-right` `bleed-bottom` `bleed-left` `allow-overflow`.
- **Image fit (opt-in):** `fit-contain` `fit-cover` `fit-slide`.

## Deferred to later phases

- Full bundled themes (dark, editorial) with token *values* + rules, and reference-deck usage (Phase 5).
- `variant`/`layout` treatments (Stage 2b).
</content>
