# Content: what to rewrite and what copies unchanged

## Copies unchanged

Both sides read Pandoc's fenced-div and attribute syntax. Copy these as written (syntax details in [core-syntax](../../emiljs/references/core-syntax.md)):

- Fenced divs and attributes, nested by colon count: `::: {.cls #id key=value}`
- `.columns` with `.column` (only the width changes, below). A bare `::: columns` is the same as `::: {.columns}`
- Callouts `.callout-note`, `-tip`, `-warning`, `-caution`, `-important`, with `title`, `appearance`, `icon`, `collapse`. A heading inside a callout is its title, not a slide break
- Tabsets `::: {.panel-tabset}` (drop `group=` and note it)
- Speaker notes `::: notes`, and `::: {.aside}`
- Math: `$x^2$`, `$$ ... $$`, and a labelled block `$$ ... $$ {#eq-x}`
- Pipe tables, task lists, definition lists, `~~strike~~`, `x^2^`, `H~2~O`, smart punctuation
- Bracketed spans `[text]{style="color: red"}`, raw `{=html}` fences, raw `<video>`, `<iframe>`, `<br>`
- Fenced code with a language

Quarto-only span classes become inline styles:

| Quarto | emil.js |
|---|---|
| `[text]{.smallcaps}` | `[text]{style="font-variant: small-caps"}` |
| `[text]{.underline}` | `[text]{style="text-decoration: underline"}` |
| `[text]{.mark}` | `[text]{style="background-color: yellow"}` |

## Steps (stepped reveal)

emil.js calls Quarto's fragments steps and has one spelling: `{.step}`. There is no `. . .`, so expand it. `.incremental` is supported on a list or a div.

**Pause `. . .`**: Quarto wraps everything after the pause, up to the next pause or the end of the slide, in one fragment. Do the same with a div, and delete the `. . .` line:

````md
First paragraph, always shown.

::: {.step}
Second paragraph, after one click.

Third paragraph, same click.
:::

::: {.step}
- Item one
- Item two
:::
````

Keep speaker notes, `::: {.aside}` and footnote blocks outside the wrapper, at the end of the slide.

When the pause falls between items of one list, or is followed by more items of that list, do not wrap one-item lists in separate divs. Put `{.step}` on the items after the pause instead (the item form below). Use the wrapper for paragraphs, images and whole blocks.

Empty `.fragment` divs that only exist so a script can advance something (`::: {.fragment .advance-slide}`) have no use here: remove them and leave a `CUSTOM_JS` todo.

**Incremental lists**: `.incremental` on a heading (the whole slide), on a div around a list, or `incremental: true` in the YAML means each top-level list item is its own step. `.incremental` on a list or on a div (`::: incremental`) is supported as is, for a list or for plain paragraphs, so keep it. For a heading `.incremental` (the whole slide) or `incremental: true` in the YAML, wrap the slide's content in `::: incremental`. `.nonincremental` is not supported: put `{.step}` only on the items that should step.

```md
- One {.step}
- Two {.step}
- Three {.step}
```

**Effects and order**: two effect classes have an emil.js equivalent, so keep `.step` and map them. `fade-in` becomes `.fade` (it fades in on its step), and `highlight-current-red`, `-green` and `-blue` become `.highlight-current`, which highlights the step while it is the current one in the accent color, not the color named, so note that. Drop every other effect class (`fade-up`, `fade-out`, `grow`, `shrink`, `strike`, `highlight-red`, ...) and note it. `fragment-index=2` becomes `at=2`: `{.fragment .fade-in fragment-index=2}` is `{.step .fade at=2}`. Elements that share a number appear together, in emil.js as in Quarto.

**Mixed slides**: Quarto always reveals every indexed fragment before any unindexed one. emil.js numbers steps in document order instead, so a slide that mixes indexed and unindexed fragments would change order if converted literally. On such a slide, write an explicit `at` on every step so the order matches Quarto: keep each indexed number, and give the unindexed ones, in document order, the numbers after the largest index. For example, three fragments written as unindexed, `fragment-index=1`, unindexed become:

```md
- Plain A {.step at=2}
- Indexed {.step at=1}
- Plain B {.step at=3}
```

## Columns, rows and stacks

| Quarto | emil.js |
|---|---|
| `::: {.column width="40%"}` | `::: {.column width=40}` (drop `%`, a pixel width converts with [convert-structure](convert-structure.md)) |
| `::: {.r-hstack}` | `::: {.columns}`, each child block wrapped in `::: {.column}`. Approximate |
| `::: {.r-vstack}` | `::: {.rows}`, each child wrapped in `::: {.row}`. Approximate |
| `layout-ncol=2` on a div | `.columns` with a `.column` per child. Approximate |
| `.r-stack`, `.r-fit-text` | Todo `LAYOUT_UNSUPPORTED`. For `.r-fit-text` keep the text and approximate with a larger size, `[text]{style="font-size: 2em"}` |
| `.codewindow` and other plugin wrapper divs | Unwrap. Keep the code fence, and the first line (a filename) as a bold paragraph above it. Note that the plugin was dropped |

Quarto decks usually nest `::: columns` around `::: {.column}` with the same number of colons, which Pandoc accepts. In emil.js the outer fence needs more colons than the inner ones, so add one colon to the outer fence for each level of nesting (`:::: {.columns}` around `::: {.column}`), and the same for `.rows`, callouts or any div that contains another div. See [layout-columns-rows](../../emiljs/references/layout-columns-rows.md).

## Positioning (`.absolute`)

Move the position out of the element's attributes and into a wrapper div. Percent values come from [convert-structure](convert-structure.md).

````md
::: {left=86.7 top=6.9 width=9.4}
![Workshop logo](images/logo.svg)
:::
````

The wrapper is required: position attributes on a bare image are not applied. Each axis is optional, so write only the ones the source set (carry `height` too when the source set it): [layout-positioning](../../emiljs/references/layout-positioning.md).

A todo for the wrapped image goes after the closing `:::`, not inside the div:

````md
::: {left=86.7 top=6.9 width=9.4}
![](images/logo.svg)
:::

<!-- TODO(convert): ALT_TEXT_MISSING images/logo.svg has no alt text -->
````

## Images

- `![alt](x.png)` stays as is. An empty alt (`![](x.png)`) stays empty and gets an `ALT_TEXT_MISSING` todo, because it could be decorative or just unwritten.
- Quarto turns a lone image paragraph with text into a figure, where the text is the caption. In emil.js alt and caption are separate. Write `![alt](x.png)`, then a caption paragraph:

```md
![A line chart of monthly signups rising](assets/signups.png)

Signups per month, 2025 {.caption}
```

The alt is `fig-alt` when the image has one, otherwise the caption text. Remove `fig-alt` from the attributes once used.
- `{.r-stretch}` becomes `{.fit-slide}` (approximate). `.nostretch` is dropped.
- `{.lightbox}`, `fig-align`, `fig-link`: drop and note.
- `width`/`height` not on an `.absolute` element: `{style="width: 366px"}`, never a bare `width=`. Math in [convert-structure](convert-structure.md).

## Code

A fence with a language copies as is. A Pandoc attribute fence is rewritten to the plain language:

````md
```{.python code-line-numbers="2-3" filename="app.py"}
```
````

becomes a fence ending in ` ```python `. `code-line-numbers` with specific lines, or reveal's `1|3-4` stepping (including `"1|"`), is a `LINE_HIGHLIGHT` todo. `filename`, `code-copy`, `code-fold`, `code-overflow`: note.

**Code that shows Quarto source** (a fence containing `:::` lines, `---` or `##`) is common in teaching decks. Copy it as a fence, using one more backtick than the longest run inside it. A fence is opaque to the fenced-div parser, so this is safe at the top level of a slide and inside a fenced div (a column, a callout) alike.

A raw `<div>` or `<span>` block that contains Markdown (common for escaped or pre-formatted text) breaks at the first blank line in emil.js. Rewrite it as a fenced div, or as a fence when it only shows source code.

A raw `<iframe>` with a relative `src` (a nested deck, a local page) copies as is. Add a `title` attribute so it has an accessible name, and note that the target file must exist. Under `--sanitize` only an `https` `src` survives.

### Executable chunks

A chunk is a fence whose header is `{r}`, `{python}`, `{julia}` and so on, with options on `#|` lines (or knitr header options such as `{r, echo=FALSE}`). You cannot run it, so its output and figures are lost.

Decide in two steps. First, does the chunk print anything (text, a table, a figure, a widget)? Code that clearly prints nothing (only `library()`, assignments, `set.seed()`, function definitions) never gets a `CHUNK_OUTPUT_MISSING` todo. Second, apply the table below, reading the chunk's own options first and the deck-wide `execute:` or `knitr: opts_chunk:` defaults for any option the chunk does not set (with no setting anywhere, `echo` is on). A `file:` option on an `include: false` chunk changes nothing: drop it.

| Chunk options | Result |
|---|---|
| `include: false` | Drop the whole chunk. No todo (setup chunks) |
| `eval: false` | Keep the fence. No todo, it never ran |
| `echo: false` and `output: false` | Drop the chunk. No todo |
| `echo: false` | No fence. A `CHUNK_OUTPUT_MISSING` todo marks the spot |
| Anything else | Keep the fence with only the language (`r`, `python`), strip every `#|` line, then add a `CHUNK_OUTPUT_MISSING` todo |

A chunk with line stepping that also prints gets two todos (`LINE_HIGHLIGHT` and `CHUNK_OUTPUT_MISSING`); one that prints nothing gets only `LINE_HIGHLIGHT`. Put the chunk's `label` and `fig-cap` in the todo, so whoever fills it in knows which figure is missing and what its caption was.

````md
```r
augment(forested_fit, new_data = forested_train)
```

<!-- TODO(convert): CHUNK_OUTPUT_MISSING chunk "forested-fit-augment": output not captured -->
````

A chunk that makes an interactive widget (an htmlwidget, a countdown timer, a plot library) prints something too: `CHUNK_OUTPUT_MISSING`, and say it is interactive in the todo.

`{dot}` becomes a plain ```` ```dot ```` fence (drop the braces and any chunk options) and the deck frontmatter gets `extensions:` with `- graphviz` (add the list, or the item, if it is missing). If the chunk had a `fig-alt` option, put it first in the fence as a `// alt: ...` line. This works with `emiljs build`; the Quarto `emiljs` format has no `graphviz` extension (it warns and keeps the fence as code).

`{ojs}`, `{mermaid}`, `{observable}`: no fence, a `DIAGRAM_BLOCK` todo. emil.js has no block for them. The source stays in the `.qmd`.

### Inline code

`` `r expr` `` and `` `{python} expr` `` are executed in Quarto. Remove them from the sentence (trim the leftover space) and add an `INLINE_CODE_REMOVED` todo on the line after the block, never inside a heading or list item:

```md
## Confusion matrix

<!-- TODO(convert): INLINE_CODE_REMOVED `r hexes("yardstick")` removed from the heading -->
```

## Footnotes

emil.js has no footnotes. reveal shows them at the bottom of the slide, which `.aside` does. Replace the marker with a superscript, and put the note in an aside at the end of the slide (before speaker notes), numbered from 1 on each slide. Approximate.

````md
Combine them with `metric_set()`.^1^

::: {.aside}
1. See the yardstick documentation for the full list.
:::
````

## Tables, cross-references, shortcodes

| Quarto | emil.js |
|---|---|
| Caption line `: Caption {#tbl-x}` under a pipe table | A paragraph `Caption {.caption}` after the table |
| `tbl-colwidths="[49,35,16]"` on the caption line (or `{tbl-colwidths=...}` after the table) | Wrap the table in `::: {col-widths="49 35 16"}` … `:::` (the values as a space-separated list). `auto` and `false` mean no widths, so write nothing. The count must match the table's columns |
| Pandoc grid, simple or multiline table | Rewrite as a pipe table if it is simple, else a `TABLE_GRID` todo |
| `@fig-x`, `@tbl-x`, `@sec-x`, `[@key]` citations | Leave the text. One `XREF_UNRESOLVED` todo per slide that has any, since numbering and bibliographies need Quarto |
| `{{< video file.mp4 >}}` | Raw `<video controls src="file.mp4"></video>` |
| `{{< video https://... >}}` | Raw `<iframe src="https://..." title="Describe the video"></iframe>` (https only) |
| Any other shortcode (`include`, `meta`, `var`, `fa`, `kbd`, `pagebreak`) | A `SHORTCODE` todo |

Todo kinds and how to resolve them: [convert-unsupported](convert-unsupported.md).
