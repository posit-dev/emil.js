# Theme vocabulary

<!-- Generated from packages/themes/src/tokens.ts. Do not edit by hand: run
     UPDATE_SKILL_PACK=1 pnpm --filter @emiljs/themes test skill-pack -->

Every valid name. Anything not listed here is rejected by the theme-aware schema (tokens, bundled classes) or has no bundled styling (variants).

## Bundled themes

Select with `theme: <name>` in the document frontmatter.

- `default`
- `dark`
- `editorial`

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
| `bg-image` | unstable |  |
| `fg` | stable |  |
| `accent` | stable |  |
| `muted` | stable |  |
| `link` | stable | `fg` |
| `header-color` | stable | `fg` |
| `code-bg` | unstable |  |
| `margin-bg` | unstable |  |
| `h1-color` | unstable | `header-color` → `fg` |
| `h2-color` | unstable | `header-color` → `fg` |
| `h3-color` | unstable | `header-color` → `fg` |
| `h4-color` | unstable | `header-color` → `fg` |
| `h5-color` | unstable | `header-color` → `fg` |
| `h6-color` | unstable | `header-color` → `fg` |
| `title-color` | unstable | `header-color` → `fg` |
| `quote-color` | unstable | `fg` |
| `subtitle-color` | unstable | `muted` |
| `attribution-color` | unstable | `muted` |
| `footer-color` | unstable | `muted` |
| `caption-color` | unstable | `muted` |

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

### Spacing

| Token | Stability | Falls through to |
|-------|-----------|------------------|
| `padding` | stable |  |
| `gap` | stable |  |
| `radius` | unstable |  |
| `logo-size` | unstable |  |

