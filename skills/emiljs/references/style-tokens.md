# Style tokens, themes and fonts

Styling is by name, never raw CSS. Three layers, most specific wins: a slide's `style:`, the document's `style:`, then the theme.

## Tokens

`style:` is a flat map of token names to values, at document or slide level.

```yaml
style:
  header-color: "#7c3aed"
  h2-color: "#0f766e"
  font-size: 1.55%
  gap: 0.4em
```

- A token name is a hyphenated stem. `header-color` becomes the CSS variable `--emiljs-header-color`
- Unknown token names fail validation. The full list is generated: [theme-vocabulary](theme-vocabulary.md)
- Specific tokens fall through to general ones: `h2-color` then `header-color` then `fg`. Set the general one to restyle everything, a specific one to override a single element
- Per-element tokens (all `unstable`) restyle one element: per-level heading `h1`..`h6` `-font-family`, `-weight`, `-font-size`, `-line-height`; `link-hover`; `code-color`, `pre-bg`, `pre-color`; `blockquote-color`, `blockquote-border`, `blockquote-bg`; `list-marker-color`, `list-gap`; `strong-color`, `em-color`; `callout-note-color`, `callout-tip-color`, `callout-warning-color`, `callout-caution-color`, `callout-important-color` (the callout rule, icon and title color per kind; the defaults are tuned for light backgrounds, so a theme on a mid-tone background re-points them to keep 3:1). Inline ones (`code`, `strong`, `em`, blockquote text) inherit the surrounding color when unset, not `fg`
- Stable tokens (`bg`, `bg-image`, `fg`, `accent`, `muted`, `link`, `header-color`, `code-bg`, `margin-bg`, fonts, `font-size`, `line-height`, `padding`, `gap`, `radius`) are safe to rely on. `unstable` tokens may be renamed
- `bg-image` is a CSS image list (`url(a.png), url(b.jpg)`, first on top) painted over `bg`; a slide's own `background:` replaces it.
- `bg` is the flat slide background color. A background image or gradient is the slide key `background`, not a token

### Percent shorthand for lengths

On `font-size`, `padding`, `gap`, `radius` and `logo-size`, a bare percentage is a share of the slide's fixed width: `font-size: 1.55%` is the same size at every viewport and in print. This differs from CSS `%`. Any other value is passed through unchanged.

## Themes

```yaml
theme: dark                       # bundled: default, dark, editorial
theme: ./themes/brand.css         # local file
theme: [dark, ./themes/brand.css] # layered, last wins
```

Theme is document-only. A theme package can also ship layout skeletons (`<name>.template.md`) and assets reached with `theme:<file>` anywhere a path is accepted, e.g. `![](theme:placeholder-photo.jpg)`.

## Fonts

Self-hosted, `.woff2` only:

```yaml
fonts:
  - family: Fraunces
    src: fonts/Fraunces.woff2     # or a list, or theme:<ref>
    weight: "400 900"             # a number or a variable range
style:
  header-font-family: "'Fraunces', Georgia, serif"
```

From Google Fonts, no file needed:

```yaml
fonts:
  - family: Inter
    provider: google
    weights: [400, 700]
```

- `fonts:` only registers the family; point a font token at it
- Both forms accept `style: italic` and a `display` value; a declaration is either `src` or `provider`, never both
- A linked Google font needs the network when the deck is viewed. `emiljs build --fetch-fonts` downloads it so the output works offline and exports do not depend on the network
- A non-woff2 source is skipped with a warning

## When the vocabulary is not enough

Reach for raw CSS only after checking a token, class or variant cannot do it. In order of preference:

1. A local theme file layered on top: `theme: [default, ./brand.css]`. Style the same `.emiljs` classes and `--emiljs-*` variables there. This keeps decks consistent and works under `--sanitize`
2. Raw HTML with an inline `style=` on one element, for a genuine one-off. This only works in trusted builds: `--sanitize` strips it, and the exporters and Quarto format rely on the same trusted path
3. A `<style>` block in a slide is possible in trusted builds but applies to the whole page, not just that slide, so scope selectors to a class you set on the slide

Whichever you use, express sizes as a share of the fixed canvas rather than viewport units, so the result is the same at every viewport and in print.

## Do not

- Use camelCase token names
- Put a color in `background:` (it builds but paints nothing; use `style: { bg: ... }`)
