# Theme vocabulary

<!-- Generated from packages/themes/src/tokens.ts. Do not edit by hand: run
     UPDATE_SKILL_PACK=1 pnpm --filter @emiljs/themes test skill-pack -->

Every valid name. Anything not listed here is rejected by the theme-aware schema (tokens, bundled classes) or has no bundled styling (variants).

## Bundled themes

Select with `theme: <name>` in the document frontmatter.

- `default`
- `dark`
- `editorial`
- `solarized-dark`
- `solarized-light`
- `nord`
- `dracula`
- `catppuccin-latte`
- `catppuccin-mocha`

## Layout variants

Set with `variant: <name>` on a slide. See [layout-variants](layout-variants.md).

- `title`
- `section`
- `content`
- `statement`
- `media`

## Classes

Set with `class:` on a slide or `{.name}` on an element. See [layout-variants](layout-variants.md) and [layout-columns-rows](layout-columns-rows.md).

- `top-left`
- `top`
- `top-right`
- `left`
- `center`
- `right`
- `bottom-left`
- `bottom`
- `bottom-right`
- `pin-slide`
- `bleed-top`
- `bleed-right`
- `bleed-bottom`
- `bleed-left`
- `full-bleed`
- `allow-overflow`
- `fit-cover`
- `fit-contain`
- `fit-slide`
- `columns`
- `column`
- `rows`
- `row`
- `callout-note`
- `callout-tip`
- `callout-warning`
- `callout-caution`
- `callout-important`
- `aside`
- `fade`
- `highlight-current`

## Style tokens

Set under `style:` at document or slide level. The name is a hyphenated stem, and an unset token falls through to the one on the right. See [style-tokens](style-tokens.md).

### Color

| Token | Stability | Falls through to |
|-------|-----------|------------------|
| `bg` | stable |  |
| `bg-image` | stable |  |
| `fg` | stable |  |
| `accent` | stable |  |
| `muted` | stable |  |
| `link` | stable | `fg` |
| `header-color` | stable | `fg` |
| `code-bg` | stable |  |
| `margin-bg` | stable |  |
| `h1-color` | unstable | `header-color` → `fg` |
| `h2-color` | unstable | `header-color` → `fg` |
| `h3-color` | unstable | `header-color` → `fg` |
| `h4-color` | unstable | `header-color` → `fg` |
| `h5-color` | unstable | `header-color` → `fg` |
| `h6-color` | unstable | `header-color` → `fg` |
| `title-color` | unstable | `h1-color` → `header-color` → `fg` |
| `quote-color` | unstable | `fg` |
| `subtitle-color` | unstable | `muted` |
| `attribution-color` | unstable | `muted` |
| `footer-color` | unstable | `muted` |
| `caption-color` | unstable | `muted` |
| `link-hover` | unstable | `link` → `fg` |
| `strong-color` | unstable |  |
| `em-color` | unstable |  |
| `code-color` | unstable |  |
| `pre-bg` | unstable | `code-bg` |
| `pre-color` | unstable | `code-color` |
| `blockquote-color` | unstable |  |
| `blockquote-border` | unstable | `accent` |
| `blockquote-bg` | unstable |  |
| `list-marker-color` | unstable | `accent` |
| `callout-note-color` | unstable |  |
| `callout-tip-color` | unstable |  |
| `callout-warning-color` | unstable |  |
| `callout-caution-color` | unstable |  |
| `callout-important-color` | unstable |  |

### Typography

| Token | Stability | Falls through to |
|-------|-----------|------------------|
| `font-family` | stable |  |
| `header-font-family` | stable |  |
| `mono-font-family` | stable |  |
| `font-size` | stable |  |
| `line-height` | stable |  |
| `scale-ratio` | unstable |  |
| `header-weight` | unstable |  |
| `title-font-family` | unstable | `header-font-family` |
| `quote-font-family` | unstable | `font-family` |
| `header-line-height` | unstable |  |
| `h1-font-family` | unstable | `header-font-family` |
| `h1-weight` | unstable | `header-weight` |
| `h1-font-size` | unstable |  |
| `h1-line-height` | unstable | `header-line-height` |
| `h2-font-family` | unstable | `header-font-family` |
| `h2-weight` | unstable | `header-weight` |
| `h2-font-size` | unstable |  |
| `h2-line-height` | unstable | `header-line-height` |
| `h3-font-family` | unstable | `header-font-family` |
| `h3-weight` | unstable | `header-weight` |
| `h3-font-size` | unstable |  |
| `h3-line-height` | unstable | `header-line-height` |
| `h4-font-family` | unstable | `header-font-family` |
| `h4-weight` | unstable | `header-weight` |
| `h4-font-size` | unstable |  |
| `h4-line-height` | unstable | `header-line-height` |
| `h5-font-family` | unstable | `header-font-family` |
| `h5-weight` | unstable | `header-weight` |
| `h5-font-size` | unstable |  |
| `h5-line-height` | unstable | `header-line-height` |
| `h6-font-family` | unstable | `header-font-family` |
| `h6-weight` | unstable | `header-weight` |
| `h6-font-size` | unstable |  |
| `h6-line-height` | unstable | `header-line-height` |

### Spacing

| Token | Stability | Falls through to |
|-------|-----------|------------------|
| `padding` | stable |  |
| `gap` | stable |  |
| `radius` | stable |  |
| `logo-size` | unstable |  |
| `list-gap` | unstable |  |

