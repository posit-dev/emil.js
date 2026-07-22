---
title: emil.js reference deck
lang: en
theme: default
---

# emil.js

The static-first slide contract: static content and print, with interactive navigation as a JS enhancement.

***

---
class: center
variant: focus
---

## A centered slide with a variant

This slide exercises a per-slide `class` and `variant`. The bundled `default`
theme defines no `focus` treatment, so `data-variant="focus"` emits but nothing
styles it: `variant` is a mechanism, and the meaning comes from a theme (see the
custom-theme deck, where `focus` recolors and centers the slide).

***

Setext heading stays ordinary content
---

A setext `h2` (a text line underlined with `---`) is unambiguous here because
slides break on `***`, not `---`. The slide above uses ATX (`##`); this one is
setext.

Fragments are visible in the static output and only stepped in deck mode:

<ul>
  <li data-fragment>First point</li>
  <li data-fragment data-fragment-index="2">Second point</li>
</ul>

***

---
style:
  header-color: "#2563eb"
  h2-color: "#e11d48"
---

# Blue heading

## But this h2 is crimson

`header-color` colors every heading; `h2-color` peels h2 off the shared
treatment. h1 falls through to `header-color`; h2 uses its own token. One flat
`style:` map, no raw CSS.

***

---
background: url(assets/city.svg)
---

# Full-bleed background

The background paints on the slide canvas and is clipped to the slide box, not
the window.

<figure>
  <blockquote>Raw HTML passes through in the trusted authoring path.</blockquote>
</figure>
