---
title: emil.js grammar-of-slides reference
lang: en
theme: default
style:
  quote-color: "#0f766e"
---

# Grammar of slides

One slide per bundled layout variant (Grammar of Slides phase 2) and content
role (phase 1) shipped so far. Complements `deck.md` (core contract
mechanics) and `deck-content-types.md` (Quarto-parity content constructs).

This deck's own document-level `style: { quote-color: "#0f766e" }` (teal)
applies to every quote below that doesn't set its own -- inherited down from
the container, the same custom-property cascade `brand.css` (`deck-custom.md`)
uses to set the token directly in a theme's own CSS instead of YAML.

***

---
variant: title
---

# emil.js

A grammar for slide styling and layout

***

---
variant: section
---

# Section one

***

---
variant: content
---

## An ordinary content slide

The default heading + body shape, named explicitly (`variant: content`) so
authors and themes have something to say "this, specifically" rather than
leaving it implicit. Visually identical to a slide with no `variant` at all
under the bundled `default` theme.

***

---
variant: statement
---

> Ship it anyway and the pager goes off at 3am.

***

## A quote outside `statement`, with an attribution

> The same blockquote, undecorated by a hero-text variant, renders as the
> `quote` content role at ordinary body size — distinguished from a plain
> paragraph by color/font-family alone, not size. A blockquote's own last
> paragraph, when it has more than one, is the `attribution` role instead.
>
> — Emil

***

---
variant: media
---

![A wide vista, full-bleed and cropped to fill the slide](assets/city.svg){.full-bleed .fit-cover}

***

---
variant: two-col
---

## Two columns

`two-col` is a chrome hint the variant itself supplies (padding, header
treatment); the side-by-side split itself comes from the bundled
`.columns`/`.column` primitive (issue #79), nested fenced divs (A14) styled
as a flexbox in `@emiljs/themes` -- no new core or contract mechanism.

:::: {.columns}
::: {.column}
Left column, ordinary prose.
:::

::: {.column width=30}
Right column, narrower via `width` on the child block.
:::
::::

***

---
variant: title
style:
  title-color: "#b45309"
  subtitle-color: "#92400e"
---

# Overriding a role token

A per-slide `style:` override still beats the role's fallback chain

***

## The same override, per-role

A `title`-role heading normally falls through `title-color -> header-color ->
fg`; the slide above overrides `title-color` directly, same as
`09-element-scoped-style` already does for `h2-color`. Every content-role
color/font-family token (`quote-color`, `subtitle-color`,
`attribution-color`, `title-font-family`, `quote-font-family`, ...) is
overridable the same way, per slide or per document.

***

---
style:
  quote-color: "#be123c"
---

> A per-slide `style:` override beats this deck's own document-level
> `quote-color`: an inline declaration on the slide itself always wins over
> one inherited from the container, standard CSS cascade, no special-cased
> precedence logic. This blockquote is rose, not the document's teal, even
> though neither sets anything else about how a quote renders.
