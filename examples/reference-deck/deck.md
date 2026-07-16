---
title: emil.js reference deck
lang: en
---

# emil.js

The static-first slide contract, rendered with zero JavaScript.

***

---
class: center
variant: inverse
---

## A centered, inverse slide

This slide exercises a per-slide `class` and `variant`.

***

Setext heading stays ordinary content
---

A setext `h2` (a text line underlined with `---`) is unambiguous here because
slides break on `***`, not `---`. The slide above uses ATX (`##`); this one is
setext.

Fragments are visible without JS and only stepped in deck mode:

<ul>
  <li data-fragment>First point</li>
  <li data-fragment data-fragment-index="2">Second point</li>
</ul>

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
