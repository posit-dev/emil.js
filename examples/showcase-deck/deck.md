---
title: emil.js showcase
extensions:
  - graphviz
  - name: shiki
    options:
      langs:
        - grammars/frob.tmLanguage.json
defaults:
  footer: "emil.js showcase"
  slide-number: true
style:
  quote-color: "#0f766e"
---

---
variant: title
footer: "variant: title"
---

# emil.js showcase
A tour of what Markdown slides can do

***

---
variant: section
footer: "variant: section"
---

# Layout variants

***

---
variant: title
footer: "variant: title"
---

# emil.js
Accessible HTML slides from Markdown

***

---
variant: statement
footer: "variant: statement"
---

> Ship it anyway and the pager goes off at 3am.

***

---
variant: media
footer: "variant: media"
---

![A wide vista, full-bleed and cropped to fill the slide](assets/city.svg){.full-bleed .fit-cover}

***

---
variant: section
footer: "variant: section"
---

# Classes

***

## One name, two scopes

A class sets placement, and the same names work at two scopes:

- **On a slide**: `class: center` in its frontmatter aligns the slide's whole content block
- **On an element**: `{.top-right}` pins just that element

The location grid is `top-left`, `top`, `top-right`, `left`, `center`, `right`, `bottom-left`, `bottom` and `bottom-right`.

***

---
class: center
---

## Slide-wide: `class: center`

The frontmatter of this slide says `class: center`, so the whole content block sits in the middle, vertically and horizontally.

***

---
class: bottom-right
---

## Slide-wide: `class: bottom-right`

Same mechanism, a different spot.

***

## On an element

This paragraph stays in the normal flow, while the two below are pinned by a class each: `{.top-right}` and `{.bottom-left}`.

A badge pinned to the top right. {.top-right}

Pinned to the bottom left. {.bottom-left}

***

## Edge classes

- `pin-slide`: flush to the slide box
- `bleed-*`: one edge flush
- `full-bleed`: fills the slide

They compose with a location.

The picture: `{.right .bleed-right}`

::: {.right .bleed-right width=30}
![A wide vista, centered on the right edge of the slide and bleeding off it](assets/city.svg)
:::

***

---
variant: section
footer: "variant: section"
---

# Content types

***

## Tables

| Left | Center | Right |
| :--- | :---: | ---: |
| a | b | c |
| 1 | 2 | 3 |

***

## Table column widths and row heights

::: {left=5 top=28 width=90 height=45 tbl-colwidths="[50,30,20]" tbl-rowheights="[25,35,40]"}
| Challenge | Solution | Tool |
|---|---|---|
| Slow builds | Cache the parse | `emiljs build` |
| Drifting layouts | Fixed canvas | `emiljs dev` |
:::

***

## Text formatting

This is ~~wrong~~ correct. Water is H~2~O and E = mc^2^.

"Smart quotes" and an em dash -- like this -- and an ellipsis...

***

## Quotes

> A blockquote renders as the `quote` content role at ordinary body size,
> distinguished from a plain paragraph by color and font family alone.
>
> -- Emil

***

## Underline, color and highlight

Markdown has no syntax for these, so they are bracketed spans with a `style`: [underlined]{style="text-decoration: underline"}, [colored]{style="color: #c0392b"} and [highlighted]{style="background-color: #fff3a3"} text, or [all three at once]{style="text-decoration: underline; color: #c0392b; background-color: #fff3a3"}.

Any CSS property works, such as [wide letter spacing]{style="letter-spacing: 0.2em"}. The text toolbar writes these for you.

***

## Lists

- [x] Ship tables, strikethrough, and typographer
- [x] Ship task lists, definition lists, and sup/sub
- [x] Ship the math emitter hook

Term
: A definition list entry.
: A second definition for the same term.

***

## Placeholder blocks: empty headings

A `placeholder` attribute marks a block as unfilled scaffolding. The heading below is empty, so the editor shows its prompt as chrome instead of literal text. A block with real content ignores the attribute.

### {placeholder="Click to add a subtitle"}

***

## Placeholder blocks: empty images

The same mechanism covers an image's `src`: the picture below has no source yet, so it renders as an unfilled picture slot rather than a broken image, and its `alt` text stays intact.

![Click to add a picture](){placeholder="Click to add a picture"}

***

## Image captions

An image-only paragraph followed by a `{.caption}` paragraph merges into one `<figure>`/`<figcaption>`. The image's `alt` and the caption stay independent: a screen reader still reads the `alt`.

![a theme-bundled placeholder picture](theme:placeholder-photo.jpg)

A theme-bundled placeholder, captioned {.caption}

***

## Aside

::: {.aside}
An aside: a fenced div with an `.aside` class.
:::

The aside above is set smaller and lighter and pinned to the bottom of the
slide, like Quarto revealjs.

***

## Callouts

::: {.callout-note}
A note: a fenced div with a bundled `.callout-*` class.
:::

::: {.callout-tip}
## Tip with a title
A first-child heading becomes the title.
:::

::: {.callout-warning title="Title from an attribute"}
The `title` attribute works too.
:::

::: {.callout-caution}
A caution.
:::

***

## Callouts: collapse

::: {.callout-note collapse="true"}
## Starts collapsed
`collapse="true"` starts closed.
:::

::: {.callout-tip collapse="false"}
## Starts expanded
`collapse="false"` starts open.
:::

***

## Callouts: appearance and icon

::: {.callout-note appearance="simple"}
`appearance="simple"`: no header background.
:::

::: {.callout-warning appearance="minimal"}
`appearance="minimal"`: a colored rule only, and no title unless you give one.
:::

::: {.callout-important icon=false}
`icon=false`: no icon.
:::

The document keys `callout-appearance` and `callout-icon` set these for every callout.

***

## Tabsets

::: {.panel-tabset}
### First tab
A fenced div with `.panel-tabset`: each heading starts a tab.

### Second tab
Arrow keys move between tabs. With no script, or in print, every panel shows.

### Third tab
Quarto's own syntax, so a Quarto tabset renders the same way.
:::

***

## Speaker notes

This slide has notes you cannot see. Press **S** to open the presenter view.

::: notes
These are the speaker notes for this slide.
:::

***

## An embed

<iframe src="assets/embed.html" width="480" height="120">
</iframe>

Raw `<video src="..." controls><source .../></video>` works the same way.

***

## Math

Inline like $x^2$, or as a block:

$$
x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}
$$

$$
\sum_{k=1}^{n} k^2 = \frac{n(n+1)(2n+1)}{6}
$$

***

## Labelled equations

An `{#eq-...}` id and `number=` after the closing `$$`:

$$
E = mc^2
$$ {#eq-energy number=1}

***

## Raw HTML

````md
```{=html}
<div class="raw-demo">

<strong>Raw HTML</strong>, blank lines and all.

</div>
```
````

```{=html}
<div class="raw-demo">

<strong>Raw HTML</strong>, blank lines and all.

</div>
```

***

## Two columns

The split comes from the bundled `.columns`/`.column` primitive below.

:::: {.columns}
::: {.column}
Left column, ordinary prose.
:::

::: {.column width=30}
Right column, narrower via `width` on the child block.
:::
::::

***

:::::: {.rows}
::::: {.row}
## Rows nesting columns

`.rows`/`.row` is the vertical counterpart to `.columns`/`.column`.
:::::

::::: {.row}
:::: {.columns}
::: {.column}
Either can nest inside the other's child for an arbitrary grid.
:::

::: {.column}
No JS height patch is needed, unlike reveal.js's version.
:::
::::
:::::
::::::

***

---
variant: section
footer: "variant: section"
---

# Code and diagrams

***

---
style:
  font-size: 1.55%
  gap: 0.4em
---

## Syntax highlighting

On by default: Shiki is a built-in extension, and `extensions: [{ name: shiki, enabled: false }]` opts out.

```js
import { parse, emit } from '@emiljs/core';

export function render(source, mode = 'scroll') {
  const deck = parse(source);
  const { html } = emit(deck, { mode });
  return deck.slides.length > 0 ? html : '';
}
```

```r
cars <- mtcars |>
  subset(cyl == 4) |>
  transform(kpl = mpg * 0.425)

summary(cars$kpl)
```

```nosuchlang
an unknown language stays plain
```

***

---
style:
  font-size: 2%
---

## Code follows the slide

A block is rendered in a light and a dark theme (`github-light` and `github-dark`), and the slide's `color-scheme` picks one. A dark variant in a theme sets it for its slide; here a fenced div sets it inline. The `themes` option picks the pair, and `style` pins one theme.

```js
const light = 'the default slide';
```

::: {style="color-scheme: dark; background: #14161a; padding: 0.6em"}

```js
const dark = 'color-scheme: dark';
```

:::

***

---
style:
  font-size: 2%
---

## Your own languages

The `shiki` extension's `langs` option loads a TextMate grammar JSON file from the deck folder (see this deck's frontmatter):

```frob
# a made-up language, from grammars/frob.tmLanguage.json
frobnicate the widget 3 times and then
repeat: "polish" until 0.5
```

***

---
style:
  font-size: 2%
---

## Diagrams with Graphviz

A `dot` fence is drawn at build time by the built-in `graphviz` extension (listed in this deck's frontmatter). It is static SVG in the surrounding text color, and a text alternative is generated from the graph (a `// alt:` line replaces it):

```dot
digraph {
  rankdir=LR;
  node [shape=box];
  Markdown -> "emil.js" -> HTML;
  "emil.js" -> Diagrams [label="extensions"];
}
```

***

---
variant: section
footer: "variant: section"
---

# Styling and tokens

***

---
style:
  header-color: "#7c3aed"
  h2-color: "#0f766e"
  h2-weight: 800
  strong-color: "#be123c"
  list-marker-color: "#0f766e"
  pre-bg: "#fef3c7"
---

## Per-slide style tokens

This heading's color is a per-slide `h2-color`, and its weight an `h2-weight`.

Per-element tokens restyle one element: **this bold text** is a `strong-color`, the bullets are a `list-marker-color`, and the code block is a `pre-bg`.

- Also: `link-hover`, `blockquote-border`, `list-gap`, `h1-font-size`, `callout-note-color`

```
pre-bg: "#fef3c7"
```

> This quote's color is a document-level `quote-color`.

***

---
background: url(assets/city.svg)
style:
  fg: "#ffffff"
---

# Background-image slide

This slide sets `background: url(assets/city.svg)` in its own frontmatter: an image or CSS gradient backdrop, distinct from the `style: { bg }` flat-color token.

***

---
background: url(assets/city.svg)
background-position: 20% 25%
background-size: 60% 60%
style:
  fg: "#ffffff"
---

# Framed background

The image is placed with `background-position` (its top-left, as a percent of
the slide box) and `background-size`; the editor's "Adjust position
and size" drags and resizes it on the canvas.

***

---
background: "linear-gradient(rgba(0, 0, 0, 0.55), rgba(0, 0, 0, 0.55)), url(assets/city.svg)"
style:
  fg: "#ffffff"
---

# Layered backgrounds

A slide's `background:` is a verbatim CSS image list with the first layer on top, so it can stack layers itself. This slide darkens `assets/city.svg` with a gradient layer. A theme stacks layers for every slide with the `bg-image` token, and a slide's own `background:` replaces that whole list.

***

---
variant: section
footer: "variant: section"
---

# Positioning and steps

***

## Per-block position

::: {left=5 top=25 width=40 height=30}
`left=5 top=25`

`width=40 height=30`
:::

::: {left=55 top=55 width=40 height=30}
`left=55 top=55`

`width=40 height=30`
:::

***

## Rotate and opacity

::: {left=8 top=30 width=38 height=45 rotate=-12}
![A wide vista, rotated with the `rotate` attribute](assets/city.svg)
:::

::: {left=58 top=40 width=34 height=25 opacity=0.4}
`opacity=0.4`
:::

***

## Flip and crop

::: {left=8 top=35 width=30 height=35 flip=both}
![A wide vista, mirrored both ways with the `flip` attribute](assets/city.svg)
:::

::: {left=58 top=35 width=30 height=35 crop=25,0,25,0}
![A wide vista, cropped with the `crop` attribute](assets/city.svg)
:::

***

## Steps

- Always visible in the static DOM
- Stepped only in deck mode, one at a time {.step}
- Marked with the `.step` shorthand, or `at=` to pin a number {.step at=2}
- Items that share a number appear together {.step at=2}

***

## Incremental

::: incremental
- A list in an `incremental` div
- steps one item at a time
:::

::: incremental
So do plain paragraphs

each one its own step
:::

***

## Step constructs

<style>
.demo-count { border-left: calc(var(--emiljs-step-local, 3) * 8px) solid #536e56; padding-left: 0.5em; }
.demo-kept[data-emiljs-step-state="before"] { opacity: 0.35; }
#demo-target[data-emiljs-step-target-state="before"] { opacity: 0.2; }
</style>

::: {.step count=3 .demo-count}
One element over three steps: `count=3`. Its bar grows with `--emiljs-step-local`.
:::

Always visible, restyled by state: `reveal=none`. {.step reveal=none .demo-kept}

::: {#demo-target}
The target of a gate: `for="#demo-target"` on an empty step.
:::

::: {.step for="#demo-target"}
:::

***

## Steps styled by state

<style>
.demo-fade { transition: opacity 200ms; }
.demo-fade[data-emiljs-step-state="before"] { opacity: 0; }
.demo-mark[data-emiljs-step-state="current"] { background: #fde68a; }
</style>

- Fades in, with CSS only {.step .demo-fade}
- Highlighted while it is the current step {.step .demo-mark}
- The final look is the default, so print shows all of it {.step}

***

## Ready-made step effects

Two classes ship with the vocabulary, so there is no CSS to write:

- Fades in on its step {.step .fade}
- Highlighted while it is the current step {.step .highlight-current}
- Print and the static page show all of it {.step}

***

## Video clips on a step

An empty step with `for` plays a clip of a video:

<video id="demo-clip" src="assets/clip.webm" muted playsinline controls width="400"></video>

::: {.step for="#demo-clip" data-step-start=0 data-step-end=2}
:::

::: {.step for="#demo-clip" data-step-start=3 data-step-end=5}
:::

One press plays seconds 0 to 2, the next 3 to 5. Stepping back rewinds.

***

---
variant: section
footer: "variant: section"
---

# Document chrome and i18n

***

---
date: "2024-01-01"
---

## Footer, date, and slide-number chrome

This deck's `defaults:` set a document-wide footer and slide number,
visible on every slide so far. This slide adds a per-slide `date` on
top of that, so its footer bar shows all three: footer text, date, and slide
number.

***

---
footer: false
---

## No footer bar

`footer: false` drops the whole bar, slide number included.

***

---
logo: "assets/city.svg"
logo-alt: "emil.js showcase logo"
---

## Logo chrome

A `logo` sits in the bottom right corner.

***

---
lang: ar
dir: rtl
---

## A per-slide language/direction override

This single slide overrides the document's `lang: en` with `lang: ar` /
`dir: rtl`; everything else in the deck stays left-to-right English.

***

## Hiding a block

The line below is hidden with `{hidden=true}`. It keeps its
space, so nothing else moves, but it is not drawn and assistive tech skips it.

This sentence is hidden and you cannot see it. {hidden=true}

This paragraph sits right after it, in the same place it would have been.

***

---
lang: ja
writing-mode: vertical-rl
---

# 縦書きタイトル

A per-slide `writing-mode: vertical-rl` override: this slide's
text flows top-to-bottom, columns progressing right-to-left, while every
other slide in this deck keeps the document's default `horizontal-tb`. A
document-level `writing-mode:` key applies the same override deck-wide (see
`examples/reference-deck/deck-writing-mode.md`).

***

---
variant: title
footer: "variant: title"
---

# That's the showcase
Open this file's source to see every syntax used above
