# Layout variants and placement classes

## Variants

`variant` names a slide's layout shape. The bundled starter set works with every theme; a theme may define more (any string round-trips, but an unrecognized one has no styling). A theme's variants are the `[data-variant~="name"]` selectors its CSS styles, so a theme needs no separate list: `emiljs lint-theme theme.css` prints the ones a file adds, and `themeVocabulary(css)` from `@emiljs/themes` returns them for the schema and for an agent's vocabulary.

| Variant | Use for | Authoring shape |
|---------|---------|-----------------|
| `title` | Opening slide | `# Title` then a subtitle line directly under it |
| `section` | Part divider | A single `# Heading` |
| `content` | Ordinary content | Heading plus body |
| `statement` | One big claim | A single blockquote: `> The claim.` |
| `media` | Image-led slide | A full-bleed image: `![Alt](a.svg){.full-bleed .fit-cover}` |

```md
---
variant: title
---

# emil.js
A grammar for slide styling and layout
```

A slide with no `variant` is an ordinary slide. `variant` can be a list; it is emitted as `data-variant="a b"`.

## Placement classes (`class:`)

Two scopes share the same names.

- **On a slide** (`class: top-right`): aligns the slide's flow content to that spot
- **On an element** (`![...](a.png){.top-right}`): pins that element to the spot

Location grid: `top-left`, `top`, `top-right`, `left`, `center`, `right`, `bottom-left`, `bottom`, `bottom-right`.

Edge behavior (element scope):

| Class | Effect |
|-------|--------|
| `pin-slide` | Pin flush to the slide box, past the content padding |
| `bleed-top`, `bleed-right`, `bleed-bottom`, `bleed-left` | Move one edge flush to the slide box (composes with a location, e.g. `bottom-right bleed-right`) |
| `full-bleed` | Fill the whole slide box (cropped to it) |
| `allow-overflow` | Slide scope. Stops clipping so content may spill past the box. Use sparingly |

Image fit (on an `<img>`): `fit-cover` and `fit-contain` fill the whole slide box, `fit-slide` fills the flow width and caps height to the slide.

Aside: `::: {.aside}` on a fenced div sets its content smaller and lighter, pinned to the bottom of the slide (visible to the audience, unlike speaker notes).

Columns and rows: [layout-columns-rows](layout-columns-rows.md).

The complete, current name list is generated: [theme-vocabulary](theme-vocabulary.md). A theme can define more classes , but a name missing from that list has no bundled styling, so check the active theme before relying on one. `vocabulary: false` in the document frontmatter turns the bundled classes off.

## Choosing

- Text and image side by side: `.columns`, not absolute positioning
- Logo or badge in a corner: an element with a location class
- Exact placement of a few things on a free-form slide: [layout-positioning](layout-positioning.md)
- A whole-deck look: `theme:` and `style:` tokens, not per-slide classes
