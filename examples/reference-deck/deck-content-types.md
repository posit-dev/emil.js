---
title: emil.js content-type reference
lang: en
theme: default
---

# Content types

One slide per Quarto-parity construct landed in `implementation/CONTENT-TYPES.md`. Complements `deck.md`, which covers the core contract mechanisms (fragments, backgrounds, style tokens, variants) rather than content constructs.

***

## Tables

| Left | Center | Right |
| :--- | :---: | ---: |
| a | b | c |
| 1 | 2 | 3 |

***

## Text formatting

This is ~~wrong~~ correct. Water is H~2~O and E = mc^2^.

"Smart quotes" and an em dash -- like this -- and an ellipsis...

***

## Lists

- [x] Ship tables, strikethrough, and typographer
- [x] Ship task lists, definition lists, and sup/sub
- [ ] Ship the math emitter hook (tracked: issue #191)

Term
: A definition list entry.
: A second definition for the same term.

***

## Aside

::: {.aside}
An aside: a fenced div with an `.aside` class (SPEC A14 + A5), no new mechanism.
:::

The aside above renders as plain content today; styling it is a themes-package concern.

***

## Callouts

::: {.callout-note}
A callout: same fenced-div mechanism as the aside above, styled as a Quarto-style
callout would be once a theme defines `.callout-note`.
:::

***

---
class: smaller
---

# Content overflow

This slide carries a per-slide `smaller` class (SPEC A5), the same mechanism
Quarto's `.smaller`/`.scrollable` classes use. No new mechanism; the bundled
theme doesn't define a `smaller` treatment yet.

***

## Media embeds

<video src="assets/sample.mp4" controls>
<source src="assets/sample.webm" type="video/webm">
</video>

<iframe src="assets/embed.html" width="480" height="120">
</iframe>

***

## Columns / rows

:::: {.columns}
::: {.column}
A `.columns`/`.column` split (issue #79): nested fenced divs (A14), no new
mechanism, styled as a flexbox in `@emiljs/themes`.
:::

::: {.column width=30}
An unequal split is authored with `width` (A13) on a `.column`, reused as its
flex-basis.
:::
::::

***

## Rows

:::::: {.rows}
::::: {.row}
`.rows`/`.row` is the vertical counterpart (naming/shape follows the user's
own `quarto-revealjs-rows`, itself modeled on Quarto's built-in `.columns`).
:::::

::::: {.row}
:::: {.columns}
::: {.column}
Either can nest inside the other's child for an arbitrary grid.
:::

::: {.column}
No JS height patch is needed here, unlike reveal.js's version.
:::
::::
:::::
::::::
