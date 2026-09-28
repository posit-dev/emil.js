---
title: emil.js grammar-of-slides reference
lang: en
theme: default
---

# Grammar of slides

One slide per bundled layout variant (Grammar of Slides phase 2) and content
role (phase 1) shipped so far. Complements `deck.md` (core contract
mechanics) and `deck-content-types.md` (Quarto-parity content constructs).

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

## Two columns (variant only, for now)

`two-col` is a chrome hint the variant itself supplies (padding, header
treatment); the actual side-by-side split is the not-yet-built
`:::{.columns}` fence (Grammar of Slides phase 5). Until that lands, a
`two-col` slide looks the same as an ordinary content slide.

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
