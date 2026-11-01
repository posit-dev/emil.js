# Frontmatter

Two levels of YAML: the **document** block (first `---` block in the file) and a **slide** block (at the start of a slide). Unknown keys are rejected. Every key below is validated by the JSON Schemas in `packages/contract/schemas/`.

## Document keys

| Key | Value | Notes |
|-----|-------|-------|
| `title` | string | Deck title |
| `theme` | name, path, package, or a list | Bundled: `default`, `dark`, `editorial`. A list layers themes, last wins. Document-only |
| `lang` | BCP-47 tag | Default `en` |
| `dir` | `ltr` or `rtl` | Default `ltr` |
| `writing-mode` | `horizontal-tb`, `vertical-rl`, `vertical-lr` | Omitted means horizontal |
| `aspect` | number (width / height) | Default 16:9. Example: `1.3333` for 4:3 |
| `autoplay` | `false`, `true`, or seconds | Auto-advance in deck mode |
| `self-contained` | boolean | One portable `.html` |
| `ogImage` | `auto`, `slide-N`, number, or boolean | Social card, needs a browser at build time |
| `shiki` | boolean | Highlighting is on by default; `false` opts out |
| `shiki-style` | Shiki theme name or a VS Code theme `.json` path | Default follows the theme |
| `shiki-langs` | list of grammar JSON paths, or `{ path, name, aliases }` | Extra languages |
| `shiki-aliases` | map, e.g. `rscript: r` | Fence names that highlight as another language |
| `extensions` | list of names, paths, or `{ name \| src, options, enabled }` | Extensions this deck turns on, in order (later wins a conflict). `emiljs build`, `dev` and `export` load them; a listed one that cannot load fails the build: [core-extensions](core-extensions.md) |
| `callout-appearance` | `default`, `simple` or `minimal` | Default look of every callout; a callout's own `appearance` wins: [core-syntax](core-syntax.md) |
| `callout-icon` | boolean | `false` hides the icon on every callout; a callout's own `icon` wins |
| `notes` | boolean | `false` removes every `::: notes` block from the output: [core-syntax](core-syntax.md) |
| `show-notes` | boolean | `true` shows each slide's speaker notes on the slide, print included. Hidden by default |
| `style` | token map | Document-wide token overrides: [style-tokens](style-tokens.md) |
| `fonts` | list of declarations | `.woff2` files or `provider: google`: [style-tokens](style-tokens.md) |
| `defaults` | any slide key | Applied to every slide unless the slide overrides it |
| `vocabulary` | boolean | `false` opts out of the bundled classes |

The `assetInlineLimit` and `noInline` build options also come from frontmatter; see [core-cli](core-cli.md).

## Slide keys

| Key | Value | Notes |
|-----|-------|-------|
| `class` | string or list | Placement and helper classes: [layout-variants](layout-variants.md) |
| `variant` | string or list | A layout shape such as `title` or `section` |
| `background` | CSS `url(...)` or gradient | Image or gradient, or a comma-separated list of them (first on top, e.g. a gradient over a `url(...)`). Replaces the theme's `bg-image` layers. A flat color is `style: { bg: ... }` instead |
| `background-position` | `"X% Y%"` | Top-left of the image as a percent of the slide box. Only with `background` |
| `background-size` | CSS size, typically `"W% H%"` | Only with `background` |
| `background-video` | URL (deck-relative path or `http(s)`) | Muted, looping, autoplaying video behind the content. Hidden in print. Not with `background-iframe` |
| `background-iframe` | `https` URL | A page embedded behind the content (non-interactive, sandboxed). `https` only. Hidden in print. Not with `background-video` |
| `lang` | BCP-47 tag | Overrides the deck language for this slide |
| `dir` | `ltr` or `rtl` | Overrides direction |
| `writing-mode` | as above | Overrides writing mode |
| `style` | token map | Per-slide token overrides |
| `footer` | string or `false` | `false` removes the whole footer bar (text, date and number) |
| `date` | string, `"auto"`, or `false` | `"auto"` bakes today's date at build time; `false` hides only the date |
| `slide-number` | boolean | Visible "N / M" in the footer bar |
| `logo` | path, `theme:` ref, or `false` | Corner logo; `false` opts out |
| `logo-alt` | string | Accessible name for the logo. Unset means decorative |
| `layout-name` | string | Names a layout skeleton in a theme template. No rendered effect |
| `locked` | boolean | Editor hint. No rendered effect |
| `hidden` | boolean | Hide the slide from output. Never inherited from `defaults` |

## Cascade

`defaults:` sets slide keys for every slide. A slide's own value wins. `hidden`, `locked` and `layout-name` are per-slide only.

```yaml
---
title: Quarterly review
lang: en
theme: dark
defaults:
  footer: "Quarterly review"
  slide-number: true
  logo: assets/logo.svg
  logo-alt: "Acme"
style:
  accent: "#0f766e"
---
```

## Typical mistakes

- `variant: [title]` works, but a string is shorter: `variant: title`
- `background: "#222"` builds without an error but paints nothing, because the value is applied as a CSS image. Use `style: { bg: "#222" }` for a flat color
- A frontmatter block at the very top of the file is always the document's. To give the first slide its own frontmatter, write the document block first (it needs at least one key, such as `title`), then the slide block after it
- A slide-only key (`variant`, `background`, `class`, ...) in the document block fails the build with "must NOT have additional properties". Put per-slide defaults under `defaults:`
- `footer: false` also removes the slide number. Use `date: false` to drop only the date
- `theme:` cannot be set per slide
- Token names are hyphenated stems (`header-color`), never camelCase
