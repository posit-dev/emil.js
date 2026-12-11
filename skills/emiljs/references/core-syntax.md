# Markdown syntax

emil.js reads CommonMark plus a few extensions. Slides are split before Markdown parsing, so a `***` inside a code fence never splits a slide.

## Slides and frontmatter

```md
---
title: Deck title
---

# Slide one

***

---
variant: section
---

# Slide two
```

- `***` on its own line starts a new slide
- First fenced `---` YAML block in the file: document frontmatter
- A fenced `---` YAML block at the start of a slide: that slide's frontmatter. On the first slide, put the document block first (with at least one key) and the slide block after it, otherwise the top block is the document's and slide-only keys fail the build
- Keys: [core-frontmatter](core-frontmatter.md)

## Attribute syntax `{...}`

Attributes go at the end of a heading or paragraph line, on an image, or after the opening fence of a fenced div.

```md
## Heading {.step}
![Alt text](a.png){.full-bleed .fit-cover}
::: {.callout-note #intro width=40}
```

- `.name` adds a class, `#name` an id, `key=value` an attribute
- Position attributes (`left`, `top`, `width`, `height`, `rotate`, `opacity`, `flip`, `crop`): [layout-positioning](layout-positioning.md)

## Fenced divs

Wrap a run of Markdown blocks in a `<div>`. Three or more colons; a longer opening fence needs a matching or longer closing fence, so fences nest.

```md
:::: {.columns}
::: {.column}
Left
:::

::: {.column width=30}
Right
:::
::::
```

Prefer a fenced div over raw `<div>`: Markdown inside raw HTML blocks breaks at blank lines.

## Callouts

Quarto's callouts: a fenced div with `.callout-note`, `.callout-tip`, `.callout-warning`, `.callout-caution` or `.callout-important`. Each gets a type color, an icon and a title (the type's English name by default).

```md
::: {.callout-tip}
## Tip with a heading title
The first-child heading becomes the title.
:::

::: {.callout-warning title="Title from an attribute" collapse="true"}
`collapse="true"` starts closed, `"false"` starts open.
:::

::: {.callout-note appearance="simple" icon=false}
`appearance` is `default`, `simple` or `minimal`.
:::
```

`callout-appearance` and `callout-icon` in the document frontmatter set the defaults for every callout. A `minimal` callout shows no title unless it has `title=`, a heading or `collapse`. Titles are English only for now.

## Tabsets

Quarto's tabsets: a fenced div with `.panel-tabset`. Each heading of the first heading level inside it starts a tab, labelled by the heading, and holds the content up to the next one.

```md
::: {.panel-tabset}
### First tab
Content of the first tab.

### Second tab
Content of the second tab.
:::
```

With JS the tabs are real (ARIA tablist, arrow keys, Home and End); without it, and in print, every panel shows stacked under its heading. Quarto's `group=` tab syncing is not supported.

## Speaker notes

Quarto's and reveal.js's notes: a fenced div with the class `notes`, in the slide it belongs to. The content is ordinary Markdown.

```md
## Results

The chart.

::: notes
Say this first. **Pause** here.

- Mention the benchmark
:::
```

`::: notes` and `::: {.notes}` are the same (a single bare word on a fence line is one class, for any fenced div). Notes are hidden from the audience in every mode, print included, and are not announced by a screen reader. Any number of blocks per slide are kept, in order. `show-notes: true` in the document frontmatter shows them on each slide instead; `notes: false` removes them from the output entirely, for a deck shared without them. Without `notes: false` they are still in the HTML, so anyone with the file can read them (`emiljs build --no-notes` does the same as the key). While presenting, press **S** in the deck to open the presenter view in a second window: the current slide, a preview of what the next click shows, the notes, a timer and a slide overview. In the editor, a pane under the canvas edits the current slide's notes.

## Content types

| Construct | Syntax |
|-----------|--------|
| Table | `\| a \| b \|` with `\| :--- \| ---: \|` alignment row |
| Table column widths, row heights | A fenced div holding only the table, with `col-widths="50 30 20"` and/or `row-heights="25 35 40"` on the fence (space-separated percent lists, one value per column or per row with the header first; normalized to total 100). Row heights need the div to be positioned with `left top width height` |
| Strikethrough | `~~text~~` (emits `<del>`) |
| Task list | `- [x] done` and `- [ ] todo` (read-only checkboxes) |
| Definition list | `Term` then `: Definition` on the next line |
| Superscript, subscript | `x^2^` and `H~2~O` |
| Smart punctuation | `"quotes"`, `--`, `...` |
| Underline, color, highlight | `[text]{style="text-decoration: underline"}`, `[text]{style="color: red"}`, `[text]{style="background-color: yellow"}` (bracketed span) |

### Styled text (bracketed spans)

Markdown has no underline, color or highlight, so inline text styling is Pandoc's bracketed span: `[text]{...}` becomes a `<span>` with those attributes. Combine properties in one `style`, add `.class` or `#id`, and nest spans or other inline Markdown inside.

```md
An [underlined]{style="text-decoration: underline"} word, some [red]{style="color: #c0392b"} text, and [both]{.note style="color: red; background-color: #fff3a3"}.
```

- Any CSS property works in a span's `style`, with any value, including on the sanitizing path. Other elements keep their narrow `style` allow-list.
- Do not write `<u>`, `<mark>` or `<font color>`: they are not in the sanitizer's allow-list, so they are dropped. Use the span.
- The brackets need the `{...}` directly after them. `[text]` alone is plain text and `[text](url)` is a link.
- The editor's text toolbar has Underline, Text color and Highlight buttons and writes these spans.

## Steps (stepped reveal)

```md
- Always shown in print and scroll
- Revealed on the first press in deck mode {.step}
- Revealed on the second press {.step at=2}
- Shares the second press with the item above {.step at=2}
```

- Steps reveal one press at a time, in document order. `at=N` pins a number; elements with the same number appear together, and a lower number later in the slide reveals earlier
- Numbers are compacted, so a lone `at=5` is one press, not five
- Steps are visible by default. They only step in deck mode. Nothing is lost in print or export
- More (`count`, `reveal=none`, `for`, styling by state in CSS): [core-steps](core-steps.md)
## Image captions

An image alone in a paragraph, followed by a paragraph marked `{.caption}`, becomes a `<figure>` with a `<figcaption>`.

```md
![A line chart of monthly signups rising](assets/signups.png)

Signups per month, 2025 {.caption}
```

`alt` and the caption are separate: alt is for assistive tech, the caption is visible text.

## Math

Pandoc rules for `$`: inline `$x^2$`, display `$$ ... $$` (own lines, or one-line `$$x$$`). `$5 and $10` stays currency. `\$` is a literal dollar. Rendered to MathML by KaTeX at build time. A formula KaTeX cannot parse stays as text and the build reports `MATH_INVALID`. A labelled block, `$$ ... $$ {#eq-x number=1}` (own-line `$$` only), carries the id and prints `(1)` after the formula; `number` is any string and is authored (Quarto writes it), not counted.

```md
$$
x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}
$$
```

## Raw HTML

Allowed in trusted builds. A bare HTML block ends at the first blank line. For HTML with blank lines use a raw fence (the info string must be exactly `{=html}`):

````md
```{=html}
<div class="x">

<strong>blank lines kept</strong>

</div>
```
````

`<video>`, `<source>` and `<iframe>` are written as raw HTML. Under `--sanitize`, `iframe` needs an `https` `src` and always gets a forced sandbox.

## Placeholders

Unfilled scaffolding, mostly for layout templates. The prompt shows as editor chrome and is never real text.

```md
## {placeholder="Click to add a title"}

![Click to add a picture](){placeholder="Click to add a picture"}
```

Content always wins: a placeholder block with real content renders the content.

## Hiding

```md
This line keeps its space but is not drawn or read. {hidden=true}
```

A whole slide: `hidden: true` in its frontmatter. It stays in the source, is skipped in presenting, print and scroll, and still counts toward "Slide N of M".

## Locked (editor-only hint)

`{locked=true}` on a block and `locked: true` on a slide tell the editor to refuse edits. They have no rendered effect.

## Not supported yet

Mermaid/Graphviz diagrams and `.incremental` list sugar. Do not invent syntax for these.
