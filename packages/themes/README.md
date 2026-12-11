# @emiljs/themes

The theme system for emil.js: the token cascade vocabulary, bundled themes, the bundled class vocabulary, the CSS↔YAML 1:1 bridge, and theme-aware JSON Schema generation. It layers on the `@emiljs/core` authoring contract (DESIGN §5.6).

> **Status:** Stage 2 + 2b complete. The class vocabulary, the CSS↔YAML bridge, the token registry, theme-aware schema generation, and nine bundled themes (`default`, `dark`, `editorial`, `solarized-dark`, `solarized-light`, `nord`, `catppuccin-latte`, `catppuccin-mocha`, `dracula`) have landed. `variant` is a list-valued, theme-defined per-slide hook (Stage 2b); `layout` was folded into it. The library bundles **no** variant vocabulary — a theme defines each variant's meaning via `[data-variant~="…"]`. Bundled themes and author-supplied themes alike are authored as **plain CSS** — there is no SCSS/Sass build step anywhere in the theme pipeline.

Writing a theme? Start with the [Writing a theme](https://github.com/EmilHvitfeldt/emil.js/blob/main/docs/guide/writing-a-theme.qmd) guide: tokens vs. rules, the `var()` convention, the bounding-box limit, stability tiers, and a worked example.

## How it fits

Core owns the token *names* and already emits authored `style:` overrides as `--emiljs-*` inline custom properties (see `@emiljs/core`, contract SPEC A11). This package supplies the *values*: theme CSS sets the `--emiljs-*` properties, class helpers style off the fixed bounding box, and the schema generator enumerates the active theme's vocabulary for editor autocomplete. The dependency arrow is one way: themes depends on `@emiljs/core` for **types only**; core never imports themes.

## The 1:1 vocabulary rule

Every theme token has one spelling across two surfaces:

```
style: key (YAML)        CSS custom property
bg                   ↔    --emiljs-bg
accent               ↔    --emiljs-accent
header-color         ↔    --emiljs-header-color
```

The shared stem is the bare `style:` key; the CSS property namespaces it as `emiljs-<stem>`. A theme author writes the custom property directly — there is no separate compile-time variable spelling to keep in sync, because there is no compile step. The theme lint (`src/lint.ts`, run on the bundled themes by `test/bridge.test.ts` and on any theme by `emiljs lint-theme`) fails if a theme's assigned/consumed `--emiljs-*` properties ever diverge from the registry.

Themes are authored as plain CSS: a theme file declares `.emiljs { --emiljs-bg: ...; --emiljs-fg: ...; }` directly. The token registry (`src/tokens.ts`) is the single source of truth that schema generation and the divergence lint read.

## Tokens vs. rules

A theme is **tokens + rules** (DESIGN §5.6), and a theme is not restricted to the token vocabulary: it writes arbitrary CSS.

- **Tokens** (`--emiljs-*`) are the *overridable vocabulary*. They obey the 1:1 rule, are governed by the divergence lint, and are enumerated in the theme-aware schema for autocomplete. This is the contract with authors.
- **Rules** are any other CSS the theme writes: selectors, typography, spacing, decorative styling, and `variant` treatments. Rules are not restricted, not enumerated, and not overridable via `style:`. A theme freely targets `.emiljs .slide h1`, `[data-variant~="focus"]`, etc. Because a variant sets `--emiljs-*` on the `section`, a per-slide `style:` override of the same token still wins (inline beats the rule).

Two things to know:

1. **Convention (not enforced):** consume tokens via `var()` so author overrides take effect. `h1 { color: var(--emiljs-header-color) }` means `style: { header-color: … }` works; `h1 { color: #333 }` means it silently won't. Tokens are the seam between "author-overridable" and "just theme CSS." A theme may also define private custom properties (e.g. `--x-internal`) that are not registered tokens; those are simply not overridable or enumerated.
2. **One hard limit (DESIGN §5.2):** theme CSS may restyle the canvas and the margin, but it **cannot let content escape the bounding box**. The box is upstream of themes.

The theme lint (issue #550) reads a theme's plain-CSS source and holds its `--emiljs-*` usage against the registry as two subset checks: every property the theme **assigns** (`--emiljs-X: …`) and every one it **consumes** (`var(--emiljs-X, …)`) must be a registered token. It is a subset (not equality) check because element-scoped tokens (see below) are authorable *fallback slots* the theme deliberately never assigns. Either check flags a stray or misspelled `--emiljs-foo`, keeping the registry and the CSS in lockstep. The same engine also reports a token assigned twice in one rule, a rule that moves or unclips the `.slide` box, a percent or viewport unit where a size should derive from `--emiljs-basis` (a warning), and info notes for contrast under WCAG AA, hardcoded colors, a `muted` not re-pointed under `prefers-contrast: more`, and a missing `color-scheme`.

The engine is `lintTheme(css, { base?, skip? })` from `@emiljs/themes/lint`, a subpath of its own so its parser (`postcss`) stays out of the package's main entry and out of browser bundles. `base` is the CSS beneath the theme (the shared rules and `default` values) so a theme that only overrides a few tokens has its palette resolved; `skip` lists rule ids to leave out. It returns `{ rule, severity, message, line? }` findings. A `/* emiljs-lint-ignore <rule> */` comment on the line before a declaration or rule silences that rule for it. The CLI wraps it as `emiljs lint-theme` (see `@emiljs/cli`).

## What the default theme styles

`src/base/rules.css` styles the whole content vocabulary, not only the headings, and every bundled theme inherits it (a theme overrides tokens, not these rules). All of it reads tokens, so a `style:` override still reaches it.

- **Rhythm:** the browser's block margins are zeroed, so the `gap` token is the only thing spacing blocks. A slide title gets the full gap before the body, `h3` to `h6` half, a loose list item's extra blocks 0.3em.
- **Lists:** accent-colored markers, a hanging indent, 0.25em between items, nested levels at 0.9em, ordered markers in bold tabular numerals.
- **Links:** keep the underline (thinner and offset), so color is never the only cue.
- **Blockquote:** an accent rule on the inline-start edge, none on a `statement` slide. Attribution is sized off the body size, not its parent.
- **Tables:** booktabs, sized to content: a 2px rule under the header, hairlines between rows, tabular numerals, no fills or vertical rules. A column's Markdown alignment still wins. A table in a fenced div with `tbl-colwidths` gets a fixed layout with those column shares (SPEC A48); `tbl-rowheights` sets row shares on a table in a positioned wrapper, where the wrapper becomes a size container and a row is `--emiljs-row-h` `cqh` (browsers do not resolve a percentage `height` on a table row).
- **Code:** a code block is set at 0.7em (about 68 columns across the content width); inline `code` and `kbd` at 0.85em, `kbd` with a hairline border and a thicker bottom edge; `mark` is a fixed dark-on-yellow pair that reads on every theme.
- **Cover and section slides:** left-aligned (`text-align: start`, so it follows the writing direction). A `statement` slide stays centered.
- **Footer:** 24.3px, inset to the content padding, slide number at the end.
- **Headings:** weight from `header-weight` (600 by default), `text-wrap: balance` on headings, subtitle and quote, `pretty` on body text.

Borders, rules and tints are mixed from the text color (`color-mix(in srgb, currentColor …)`), so `dark` and `editorial` adapt with no tokens of their own. Pinned elements (`top-left`, `bottom-right`, `.aside`) inset by the `padding` token, so they line up with the content edge.

## v0 token vocabulary and stability tiers

Tiers: **stable** (third-party themes may rely on these; renames are breaking), **unstable** (may change during v0), **reserved** (not author-overridable via `style:`).

A token is promoted to stable when a real theme needs it, the shared rules or core read it with a default of its own, and its name is settled. `bg-image`, `code-bg`, `margin-bg` and `radius` were promoted on those grounds (issue #552): the bundled themes set `code-bg` and `margin-bg` (and `radius` through `default`), and `bg-image` is defined by core (SPEC A38, default `none`). `scale-ratio`, `header-weight` and the per-element tokens stay unstable until the element-token vocabulary settles. A test (`test/tokens.test.ts`) pins the stable set, so promoting or demoting a token is a deliberate edit that also updates the tables below.

### Changes to tokens

- **Stable:** a rename or removal is a breaking change, and the changelog says so.
- **Unstable:** a rename ships with a line in the changelog, and the old `--emiljs-<name>` keeps working for one release through a fallback in `base/rules.css` (the new name wins when both are set), so a theme has a release to move over.
- This is the policy only. No alias mechanism exists yet, because no token has been renamed since it was written. The first rename builds it: a registry field for the previous name, read by the shared rules.

### Color

| `style` key    | CSS property            | Meaning                        | Tier     |
| -------------- | ----------------------- | ------------------------------ | -------- |
| `bg`           | `--emiljs-bg`           | slide background               | stable   |
| `fg`           | `--emiljs-fg`           | body text                      | stable   |
| `accent`       | `--emiljs-accent`       | accent / primary               | stable   |
| `muted`        | `--emiljs-muted`        | secondary / de-emphasized text | stable   |
| `link`         | `--emiljs-link`         | link color                     | stable   |
| `header-color` | `--emiljs-header-color` | heading color                  | stable   |
| `bg-image`     | `--emiljs-bg-image`     | stacked background image layers (CSS image list, first on top; a per-slide `background:` replaces it) | stable |
| `code-bg`      | `--emiljs-code-bg`      | inline/block code background   | stable   |
| `margin-bg`    | `--emiljs-margin-bg`    | letterbox margin around canvas | stable   |

### Element-scoped tokens

Names are always hyphenated stems: the token name is exactly its `--emiljs-<name>` CSS stem. General tokens are single-concept (`header-color`); for finer grain a token can name a specific element (`h2-color`). Authoring stays a flat `style:` map; the theme's `var()` fallback chains resolve specific-over-general, so setting the general token styles all elements and setting the specific one peels just that element off:

```yaml
style:
  header-color: blue # every heading
  h2-color: red # but h2 specifically
```

Each element token declares a `fallback` parent in the registry (`h2-color → header-color → fg`); the theme reads the whole chain (`var(--emiljs-h2-color, var(--emiljs-header-color, var(--emiljs-fg)))`), so a specific slot is a *fallback slot* — unset by the theme, zero emitted CSS, overridable per slide.

The vocabulary covers headings (`hN-color`, and per level `hN-font-family`, `hN-weight`, `hN-font-size`, `hN-line-height`, with a general `header-line-height`), links (`link-hover`), code (`code-color`, `pre-bg`, `pre-color`), blockquotes (`blockquote-color`, `blockquote-border`, `blockquote-bg`), lists (`list-marker-color`, `list-gap`) emphasis (`strong-color`, `em-color`) and callouts (`callout-note-color`, `callout-tip-color`, `callout-warning-color`, `callout-caution-color`, `callout-important-color`, root slots whose vocabulary defaults suit light backgrounds), all `unstable`. Two kinds of slot: those with a registry `fallback` (`pre-bg` -> `code-bg`) read the whole chain in the CSS, and *root slots* (`code-color`, `strong-color`, `em-color`, `blockquote-color`, `blockquote-bg`, `list-gap`, `hN-font-size`, `callout-<kind>-color`) have no parent: the CSS supplies their default (`inherit` for the inline elements, so they never recolor text inside a heading or link; `transparent`, `0.25em`, or the `scale-ratio` step for the others). A `TokenDef` may also carry a `section` (`headings`, `code`, `quotes-lists`, `inline`), which only tells the editor which collapsed group to list it in. A theme author who wants a different default for a root slot assigns it in the theme CSS like any other token.

| `style` key             | CSS property          | Meaning                 | Tier     |
| ----------------------- | --------------------- | ----------------------- | -------- |
| `h1-color` … `h6-color` | `--emiljs-h{n}-color` | per-level heading color | unstable |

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
| `radius`    | `--emiljs-radius`  | corner radius for boxed elements | stable   |

### Structural

| key      | CSS property      | Meaning                  | Tier                                |
| -------- | ----------------- | ------------------------ | ----------------------------------- |
| `aspect` | `--emiljs-aspect` | canvas aspect ratio      | stable (document key, not `style:`) |
| `basis`  | `--emiljs-basis`  | fixed pixel canvas basis | reserved (not overridable)          |

## Visual snapshots

`pnpm --filter @emiljs/themes test:e2e` includes screenshot tests of the bundled themes (`e2e/snapshots.spec.ts`): a review deck under every bundled theme, per slide on screen and in print. Baselines are rendered on Linux only, with fonts pinned to Liberation, so the tests skip on other platforms. After an intentional theme change, run the "Update snapshots" workflow from the Actions tab (it commits new baselines to the branch), then review the image diff in the PR.

## Class vocabulary (bundled, theme-independent) — Phase 3

- **Location grid:** `top-left` `top` `top-right` `left` `center` `right` `bottom-left` `bottom` `bottom-right`, plus a `pin-slide` modifier.
- **Edge-clipping:** `full-bleed` `bleed-top` `bleed-right` `bleed-bottom` `bleed-left` `allow-overflow`.
- **Image fit (opt-in):** `fit-contain` `fit-cover` `fit-slide`.
- **Aside (issue #265):** `aside`, on a fenced div. Smaller, lighter text pinned to the bottom of the slide, like Quarto revealjs.
- **Callouts (issue #266):** `callout-note` `callout-tip` `callout-warning` `callout-caution` `callout-important`, on a fenced div. Core adds a `.callout-title` (a `<summary>` in a `<details>` for `collapse`) and `data-callout-appearance` / `data-callout-icon`; this package paints them (type color, icon, `default`/`simple`/`minimal`, collapse chevron). Colors come from block-local custom properties, not `style:` tokens.

## `variant` (a theme-defined hook, with a small bundled starter set)

`variant` is a list-valued per-slide key (mirroring `class`): authored as a string or list, emitted by core as one space-separated `data-variant` attribute. The library bundles only a starter set of layout shapes (`LAYOUT_VARIANTS`: `title`, `section`, `content`, `statement`, `media`, styled in `base/rules.css`); a theme decides what any other name means, matched with the `~=` word-attribute selector:

```css
.emiljs .slide[data-variant~='focus'] {
  --emiljs-bg: #0b3d2e; /* recolor via a token, so a per-slide `style:` still wins */
  text-align: center;
}
```

### Which variants a theme offers

The variants a theme offers are the ones its CSS styles (issue #552), so a theme declares nothing separately and its list cannot drift from its rules. Two functions in the main entry read them, with no parser and no dependency, so they run in the browser as well as in Node:

- `scanVariants(css)` returns the names styled by `[data-variant~="x"]` and `[data-variant="x"]` selectors (quoted or bare, in `:is()`, `@media` or nesting), in first-seen order, once each. Comments, `:not(...)`, partial selectors (`^=`, `*=`) and values with a space are not counted.
- `themeVocabulary(css)` is `{ variants }`: the bundled starter set first, then what the CSS adds. It takes one CSS string or the layers in cascade order, and its result goes to `generateThemeSchema` for autocomplete, to the AI skills as `ctx.vocabulary`, and to the editor's `variants` prop.

It is a text scan, so it cannot carry a description of a variant, and it can find a selector that was not meant as one. Scanning the bundled CSS finds exactly the four starter variants the shared rules style (`content` needs no rule), and a test pins that. `emiljs lint-theme` prints the variants a file adds.

`layout` was folded into `variant`: a spatial-arrangement variant is just another `data-variant` name. Two follow-ons are parked (not blocking) in [#28](https://github.com/EmilHvitfeldt/emil.js/issues/28): whether to ship a bundled baseline variant vocabulary, and spatial-arrangement variants.
