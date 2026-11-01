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

# emil.js showcase

A tour of (almost) everything the grammar of slides can do -- also the deck
the canvas editor opens with (`pnpm --filter @emiljs/editor-app tauri dev`),
grown into a tech-demo and debugging tool. Not exhaustive: slides further
down call out what's deliberately left out, and why.

***

# Welcome to the emil.js canvas editor

Click a block, drag or resize it, or double-click to edit its text.

***

# Second slide

- Try dragging this list

***

# Third slide

Drag a thumbnail in the filmstrip to reorder slides.

***

# Fourth slide

- Reordering writes back through the parser
- The deck's Markdown source updates to match

***

# Fifth slide

Thanks for trying the editor. Everything below is the rest of the showcase.

***

---
variant: section
---

# Layout variants

***

---
variant: title
---

# emil.js
A grammar for slide styling and layout

***

---
variant: statement
---

> Ship it anyway and the pager goes off at 3am.

***

## A quote outside `statement`

> The same blockquote, undecorated by a hero-text variant, renders as the
> `quote` content role at ordinary body size -- distinguished from a plain
> paragraph by color/font-family alone.
>
> -- Emil

***

---
variant: media
---

![A wide vista, full-bleed and cropped to fill the slide](assets/city.svg){.full-bleed .fit-cover}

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

---
class: center
---

## Centered slide

A per-slide `class: center` (SPEC A5) centers the slide's content block, vertically and horizontally.

The same location grid has `top-left`, `top`, `top-right`, `left`, `right` and the `bottom*` anchors.

***

---
variant: section
---

# Content types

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

## Underline, color and highlight

Markdown has no syntax for these, so they are bracketed spans (SPEC A43) with a `style`: [underlined]{style="text-decoration: underline"}, [colored]{style="color: #c0392b"} and [highlighted]{style="background-color: #fff3a3"} text, or [all three at once]{style="text-decoration: underline; color: #c0392b; background-color: #fff3a3"}.

Any CSS property works, such as [wide letter spacing]{style="letter-spacing: 0.2em"}. The text toolbar writes these for you.

***

## Lists

- [x] Ship tables, strikethrough, and typographer
- [x] Ship task lists, definition lists, and sup/sub
- [ ] Ship the math emitter hook (tracked: issue #191)

Term
: A definition list entry.
: A second definition for the same term.

***

## Placeholder blocks: empty headings

A `placeholder` attribute marks a block as unfilled scaffolding (SPEC A25):
the heading below is empty, so the editor shows its prompt text as chrome
instead of literal boilerplate. A block with real content ignores the
attribute entirely -- content always wins over a prompt that was never
cleared.

### {placeholder="Click to add a subtitle"}

***

## Placeholder blocks: empty images

The same mechanism covers an image's `src` (SPEC A26): the picture below has
no source yet, so it renders as an unfilled picture slot rather than a
broken image, leaving its `alt` text (here, the prompt itself) intact.

![Click to add a picture](){placeholder="Click to add a picture"}

***

## Fill an image placeholder (issue #318)

![Click to add a picture](){placeholder="Click to add a picture"}

***

## Theme-bundled default assets

A theme package can ship its own default/placeholder assets (issue #270): a
bundled `assets/` directory sibling to its CSS entry, referenced from any
deck via the `theme:<ref>` scheme -- resolved against the *active* theme,
the same "last source wins" rule `theme:` frontmatter cascading follows.
Unlike SPEC A26's empty-`src` placeholder, this is a real image the author
can still replace like any other.

![a theme-bundled placeholder picture](theme:placeholder-photo.jpg)

***

## How `theme:` assets resolve

The active theme (here, the bundled `default` theme's own
`default.assets/placeholder-photo.jpg`) already supplies something sensible
to show, the way a layout skeleton's picture placeholder can ship pre-filled
rather than an empty box. `@emiljs/cli` resolves it at build time (copied
into `theme-assets/` for a linked build, inlined as a `data:` URI for
`--self-contained`); a `theme:` ref the active theme has no matching asset
for warns, non-blocking, the same as an unfilled placeholder (SPEC A25/A26).

***

## Image captions

An image-only paragraph immediately followed by a `{.caption}`-marked
paragraph merges into one `<figure>`/`<figcaption>` (SPEC A29, issue #85).
`.caption` is consumed, not passed through as a literal class; `alt` (on the
image) and the caption text stay independent -- a screen reader still reads
the `alt`, and the caption is the separate, sighted text below the image.

![a theme-bundled placeholder picture](theme:placeholder-photo.jpg)

A theme-bundled placeholder, captioned {.caption}

***

## Aside

::: {.aside}
An aside: a fenced div with an `.aside` class (SPEC A14 + A5), no new mechanism.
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

***

## Callouts: more types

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

The document keys `callout-appearance` and `callout-icon` set these for every callout.

***

## Callouts: important and icon

::: {.callout-important}
Important, with its icon.
:::

::: {.callout-important icon=false}
`icon=false`: no icon.
:::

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

This slide carries notes you cannot see: a `::: notes` fenced div (SPEC A42),
the same syntax as Quarto and reveal.js. They are hidden in every mode, print
included, and a screen reader does not read them.

Press **S** to open the presenter view: the current slide, a preview of what
the next click shows, these notes, a timer and a slide overview. `show-notes:
true` in the document frontmatter shows the notes on each slide instead;
`notes: false` removes them from the output.

::: notes
These are the speaker notes for this slide. They are **Markdown**.

- Point out that nothing on the slide shows them
- They appear in the presenter view, which follows the deck both ways
:::

***

## An embed

<iframe src="assets/embed.html" width="480" height="120">
</iframe>

Raw `<video src="..." controls><source .../></video>` works the same way
(SPEC A21); omitted here since this package ships no sample video asset.

***

## Math

Write TeX between dollar signs (SPEC A36): inline like $x^2$, or as a block
between `$$` lines. A price such as $5 stays text. KaTeX renders it to MathML,
the same markup from `emiljs build`, the editor and Quarto, and it survives
sanitizing (SPEC A35).

$$
x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}
$$

$$
\sum_{k=1}^{n} k^2 = \frac{n(n+1)(2n+1)}{6}
$$

***

## Labelled equations

A `{#eq-...}` after the closing `$$` makes the block linkable, and
`number=` prints its number (SPEC A41). Quarto's `format: emiljs` writes both
for `{#eq-x}` equations and resolves `@eq-x`.

$$
E = mc^2
$$ {#eq-energy number=1}

***

## Raw HTML with blank lines

A bare HTML block ends at the first blank line. Pandoc's raw fence, an info
string of exactly `{=html}` (SPEC A34), ends at its closing fence instead, so
generated HTML keeps its blank lines:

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

It is trusted-mode only, like any raw HTML.

***

## Rows nesting columns

:::::: {.rows}
::::: {.row}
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

## Typography: lists and links

- Bullets take the accent color, with a hanging indent
  - Nested levels step down in size
  - [A link keeps its underline](https://example.com), so color is never the only cue
- Spacing comes from the `gap` token, not browser margins

1. Ordered markers are bold with tabular numerals
2. Two-digit numbers still line up

***

## Typography: a numeric table

| Region        | Q3 revenue | Growth | Churn |
| :------------ | ---------: | -----: | ----: |
| North America |      $4.2M |   +14% |  1.8% |
| Europe        |      $2.9M |    +9% |  2.4% |
| Asia Pacific  |      $1.7M |   +21% |  3.1% |

A heavy rule under the header and hairlines between rows, with no fills, so it prints as it looks.

***

## Typography: code, keys and marks

Inline `code`, the key <kbd>Ctrl</kbd> + <kbd>C</kbd>, and a <mark>marked phrase</mark> sit a step below the text around them.

```python
def greet(name: str) -> str:
    return f"Hello, {name}"
```

***

---
variant: section
---

# Styling and tokens

***

---
style:
  header-color: "#7c3aed"
  h2-color: "#0f766e"
---

## Per-slide style tokens

This heading's color comes from a per-slide `style: { h2-color }` override,
beating the fallback chain (`h2-color` -> `header-color` -> `fg`). The
document-level `quote-color` set in this deck's own frontmatter still applies
to any quote that doesn't set its own -- same cascade, just at a different
level.

> A quote on this slide, colored by the document-level `quote-color`.

***

## Background image

::: {.aside}
The slide after this one sets `background: url(assets/city.svg)` in its own
frontmatter (SPEC A3) -- an image or CSS gradient backdrop, distinct from the
`style: { bg }` flat-color token.
:::

***

---
background: url(assets/city.svg)
style:
  fg: "#ffffff"
---

# Background-image slide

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
the slide box) and `background-size` (SPEC A3); the editor's "Adjust position
and size" drags and resizes it on the canvas.

***

---
background: "linear-gradient(rgba(0, 0, 0, 0.55), rgba(0, 0, 0, 0.55)), url(assets/city.svg)"
style:
  fg: "#ffffff"
---

# Layered backgrounds

A slide's `background:` (SPEC A3) is a verbatim CSS image list with the first layer on top, so it can stack layers itself. This slide darkens `assets/city.svg` with a gradient layer. A theme stacks layers for every slide with the `bg-image` token (SPEC A38), and a slide's own `background:` replaces that whole list.

***

## Video and iframe backgrounds

A slide can put a muted, looping video or an `https` page behind its content
(SPEC A37). Shown as source here, since this package ships no sample video and
an iframe background must be `https`:

```yaml
---
background-video: assets/loop.mp4
---
```

```yaml
---
background-iframe: https://example.com/embed
---
```

Both are decorative, non-interactive and hidden in print.

***

---
variant: section
---

# Positioning and steps

***

## Per-block position

::: {left=5 top=15 width=40 height=30}
Positioned block one (SPEC A13): `left`/`top`/`width`/`height` on a fenced
div, consumed as `--emiljs-pos-*` custom properties.
:::

::: {left=55 top=55 width=40 height=30}
Positioned block two, same mechanism, different coordinates.
:::

::: {left=5 top=55 width=30 height=25 rotate=-12}
![A wide vista, rotated to show off the `rotate` attribute](assets/city.svg)
:::

::: {left=70 top=5 width=25 height=20 opacity=0.4}
Faded block (issue #208): `opacity` on the same fenced div, consumed as `--emiljs-pos-o`.
:::

::: {left=70 top=30 width=25 height=20 flip=both}
![A wide vista, mirrored both ways to show off the `flip` attribute](assets/city.svg)
:::

::: {left=70 top=55 width=25 height=20 crop=25,0,25,0}
![A wide vista, cropped to show off the `crop` attribute (issue #209)](assets/city.svg)
:::

***

## Steps

- Always visible in the static DOM
- Stepped only in deck mode, one at a time {.step}
- Marked with the `.step` shorthand, or `at=` to pin a number {.step at=2}
- Items that share a number appear together {.step at=2}

***

## Step constructs

<style>
.demo-count { border-left: calc(var(--emiljs-step-local, 3) * 8px) solid #536e56; padding-left: 0.5em; }
.demo-kept[data-emiljs-step-state="before"] { opacity: 0.35; }
#demo-target[data-emiljs-step-target-state="before"] { opacity: 0.2; }
</style>

::: {.step count=3 .demo-count}
One element over three steps: `count=3` (SPEC A45). Its bar grows with `--emiljs-step-local`.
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

## Linking to a step

In a built page the address follows the deck: `#s3` is slide 3, and `#s3/2` is slide 3 at step 2.

- Open it from a shared link and it lands there, without animation
- A step past the slide's last is clamped to its last
- Step 0 is left out, so `#s3` still means the start of slide 3

***

---
variant: section
---

# Document chrome, i18n, and themes

***

---
date: "2024-01-01"
---

## Footer, date, and slide-number chrome

This deck's `defaults:` set a document-wide footer and slide number (SPEC
A24), visible on every slide so far. This slide adds a per-slide `date` on
top of that, so its footer bar shows all three: footer text, date, and slide
number.

***

---
footer: false
---

## Opting out of the whole footer bar

`footer: false` doesn't just blank the footer text -- it drops the entire
generated `.emiljs-footer` element for this slide, slide number included.
`date: false` is narrower: it suppresses only the date, leaving footer text
and slide number alone.

***

---
logo: "assets/city.svg"
logo-alt: "emil.js showcase logo"
---

## Logo chrome

A per-slide `logo` (SPEC A30) emits a generated `img.emiljs-logo`, anchored to
the bottom-right corner by default. Like footer/date/slide-number, it's
usually set once via document `defaults` and cascaded to every slide, with a
per-slide `logo: false` opt-out; `logo-alt` is optional (an unset logo is
decorative, `alt=""`) since a logo is branding chrome, not content.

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

The line below is hidden with `{hidden=true}` (issue #173). It keeps its
space, so nothing else moves, but it is not drawn and assistive tech skips it.

This sentence is hidden and you cannot see it. {hidden=true}

This paragraph sits right after it, in the same place it would have been.

***

---
lang: ja
writing-mode: vertical-rl
---

# 縦書きタイトル

A per-slide `writing-mode: vertical-rl` override (issue #81): this slide's
text flows top-to-bottom, columns progressing right-to-left, while every
other slide in this deck keeps the document's default `horizontal-tb`. A
document-level `writing-mode:` key applies the same override deck-wide (see
`examples/reference-deck/deck-writing-mode.md`).

***

## Themes

This deck uses the bundled `default` theme. Three bundled themes ship
(`default`, `dark`, `editorial`), selected via `theme: <name>`; a deck can
also point at a local CSS file (`theme: ./themes/brand.css`), an npm
package, or layer several (`theme: [dark, ./themes/brand.css]`, last wins).
See `examples/reference-deck/deck-{dark,editorial,custom,layered}.md` for a
live example of each.

***

## Build/export options (not visible in this rendering)

- `self-contained: true` (or `--self-contained`) -- one portable `.html`
  with CSS/runtime/assets inlined
- `ogImage: auto` (or `--og-image`) -- a generated 1200x630 social card plus
  `<meta>` og/twitter tags
- CLI flags export to PDF, PNG, and PPTX

***

## More build/export options

- `vocabulary: false` frontmatter opts a whole document out of the bundled
  class vocabulary (location grid, edge-clipping, `.columns`/`.rows`, etc.)
- This deck itself sets a widescreen `aspect: 1.7778` in its frontmatter
  (SPEC A11's `--emiljs-aspect`)

***

---
variant: section
---

# Not built yet

***

## Deliberately not demonstrated here

- Custom TeX macros for math -- the `renderMath` hook has no macro setting in a deck yet
- Markdown sugar for incremental lists (`.incremental`) -- issue #185
- Script behaviors on steps (`deck.steps.define`) -- a runtime API, not
  Markdown; covered by `e2e/steps-behaviors.spec.ts`
- One printed page per step (`emiljs export --format pdf --steps`) -- a CLI
  flag, not Markdown; covered by `packages/cli/test/export.test.ts`
- Mermaid diagrams, tabsets -- not yet implemented (Graphviz is the `graphviz` extension, shown by its own slide)
- Third-party extensions (`extensions:`, SPEC A46 and A47) -- loaded by the
  CLI, but the editor app, which also runs this deck, loads only the first-party
  ones (it draws the diagram slide, and reports any other); Shiki and KaTeX are
  built in, and this deck lists Graphviz and configures Shiki's `langs`;
  covered by `packages/cli/test/extensions.test.ts`
- An extension's runtime half (`runtime.js`, SPEC A47) -- it adds behavior to
  a deck-mode page, so it needs a script of its own; the working example is
  `examples/extensions/step-counter`, covered by its `converge` test and the
  showcase e2e specs for step behaviors
- An extension's CSS, vocabulary and layout templates (`style.css`, `vocabulary`,
  `template.md`, SPEC A47) -- they come from an extension folder next to the
  deck, which the editor app cannot load; the working example is
  `examples/extensions/callouts`, covered by `packages/cli/test/extensions.test.ts`
- Self-hosted fonts (`fonts:`, SPEC A31, issue #227) -- implemented, but a
  demo needs a bundled OFL-licensed `.woff2` in this folder, which hasn't been
  chosen yet
- The `shiki` extension's `aliases` option (SPEC A20, A47) -- covered by tests in `packages/cli/test/highlight.test.ts`
- The `shiki` extension's `style: theme.json` option, a custom VS Code theme file (SPEC A20, A47) -- it would restyle every code block in the deck, and the editor app cannot read it; covered by tests in `packages/cli/test/highlight.test.ts`
  rather than a demo slide, to keep this deck's frontmatter free of options
  that only exist for a demo
- Layout-skeleton decks and `layout-name` (SPEC A27, issue #271) -- a
  theme-authoring/tooling convention, not an author-facing Markdown
  construct, so it has no demo slide here by design
- `locked=true` on a block (SPEC A13, issue #172) -- an editor-only hint with
  no rendered effect (it is stripped from the output), so there is nothing
  visible to demonstrate; it only changes what the editor lets you do
- `locked: true` slide frontmatter (SPEC A32, issue #172) -- the same
  editor-only hint for a whole slide, likewise never rendered
- `hidden: true` slide frontmatter (SPEC A33, issue #173) -- it has a rendered
  effect, but that effect is the slide disappearing from presenting, print and
  scroll, so a demo slide would just vanish from this deck

***

---
style:
  font-size: 1.55%
  gap: 0.4em
---

## Syntax highlighting

On by default: Shiki is a built-in extension, and `extensions: [{ name: shiki, enabled: false }]` opts out (SPEC A20, A47).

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

A `dot` fence is drawn at build time by the built-in `graphviz` extension (listed in this deck's frontmatter, SPEC A46, A47). It is static SVG in the surrounding text color, and a text alternative is generated from the graph (a `// alt:` line replaces it):

```dot
digraph {
  rankdir=LR;
  node [shape=box];
  Markdown -> "emil.js" -> HTML;
  "emil.js" -> Diagrams [label="extensions"];
}
```

***

# That's the showcase

Most of what's landed, in one deck. Open this file's source
(`examples/showcase-deck/deck.md`) to see every trigger syntax used above.
