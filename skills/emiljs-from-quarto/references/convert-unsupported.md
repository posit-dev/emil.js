# What does not carry over

Nothing is dropped silently. Each item is either a **todo** (content or behavior is lost, someone must act), an **approximation** (mapped, but look at it), or a **note** (mapped or ignorable, mention it once).

## The todo marker

An HTML comment on its own line, directly after the block it belongs to. Never inside a heading or a list item. The kind comes first, so it is greppable:

```md
<!-- TODO(convert): CHUNK_OUTPUT_MISSING chunk "conf-mat": output not captured (fig-cap: "Confusion matrix") -->
```

```sh
grep -n 'TODO(convert)' deck.md
```

The comment is invisible on the slide. It stays in the HTML of a normal build and is stripped by `--sanitize`, so resolve or remove the todos before publishing. Do not use a visible placeholder on the slide.

## Todo kinds

| Kind | When | Resolve by |
|---|---|---|
| `CHUNK_OUTPUT_MISSING` | An executed chunk printed output or made a figure or widget | Run the code (in R, Python or `quarto render`), export the figure to `assets/`, insert `![Alt text](assets/x.png)` with real alt text, or paste the text output into a fence. An interactive widget has nothing to export: use a static image, a raw HTML embed, or accept the cut. Delete the todo |
| `INLINE_CODE_REMOVED` | `` `r expr` `` or `` `{python} expr` `` was in the text | Evaluate the expression and write the value into the sentence |
| `ALT_TEXT_MISSING` | An image had no alt text | Describe the image. If it is purely decorative, leave the alt empty and delete the todo |
| `AUTO_ANIMATE` | `auto-animate`, `data-id` | Split into plain slides, or accept the cut. emil.js has no auto-animate |
| `SCROLLABLE` | `.scrollable` | The canvas is a fixed box. Split the slide or shorten the content |
| `LINE_HIGHLIGHT` | `code-line-numbers` with lines, reveal line stepping, `# <1>` annotations | Remove the highlighting, or split the code across slides. Not supported |
| `DIAGRAM_BLOCK` | `{mermaid}`, `{ojs}`, `{observable}` (`{dot}` converts to a `dot` fence) | Render the diagram to an image and insert it with alt text |
| `XREF_UNRESOLVED` | `@fig-x`, `@tbl-x`, `@sec-x`, `[@cite]` | Write the reference as plain text, for example "Figure 2" |
| `SHORTCODE` | A shortcode other than `video` | Inline its result by hand |
| `TABLE_GRID` | A Pandoc grid, simple or multiline table | Rewrite as a pipe table |
| `LAYOUT_UNSUPPORTED` | `.r-stack`, `.r-fit-text` | Redesign the slide with `.columns`, `.rows` or [layout-positioning](../../emiljs/references/layout-positioning.md). For `.r-fit-text`, pick the font size by eye |
| `CUSTOM_JS` | Behavior driven by the deck's own JavaScript (`include-after-body`, `.advance-slide` fragments, custom reveal API calls) | Re-create it with plain slides, or accept the cut. emil.js has no custom script hook |

## Notes and approximations (summary only, no marker)

Approximations to ask the user to check visually:

- `.center` became `class: center`, which also centers the text horizontally
- `.r-hstack` and `.r-vstack` became `.columns` and `.rows`
- `.r-stretch` became `.fit-slide`
- Footnotes became a numbered `.aside`
- `layout-ncol` became `.columns`
- A reveal theme name became `dark` or the default theme

Notes to mention once each:

- Effect classes dropped from fragments (all but `fade-in` and `highlight-current-*`, which became `.fade` and `.highlight-current`), tabset `group=`, `.lightbox`, `fig-align`, `filename`, `code-copy`, `code-fold`
- `.smaller` dropped (suggest `style: { font-size }` if `--check` finds overflow)
- `transition`, `background-transition`, `transition-speed`, and the reveal runtime keys (`navigation-mode`, `controls`, `progress`, `chalkboard`, `menu`, `multiplex`, `preview-links`, `auto-stretch`)
- `background-position`, `-repeat`, `-opacity`, `background-interactive`, and `visibility="uncounted"`
- `logo` without a `logo-alt`
- Custom classes kept as classes (`.red1-full`, `.blue`), which do nothing until a theme defines them
- Plugin wrappers unwrapped (`.codewindow`), and plugin or filter keys (`revealjs-plugins`, `filters`)
- A derived format (`yule-revealjs`) treated as revealjs, with the 1050 x 700 canvas assumed
- Image-only slides (an empty heading with only a background), which have no text alternative
- A `::: footer` whose links became plain text
- Unmapped document keys and files: a `.scss` theme, `_brand.yml`, `css`, `include-*`, `template-partials`, `bibliography`, `filters`, `revealjs-plugins`, `execute` and `knitr` options

For a `.scss` theme or brand file, suggest the nearest route: `style:` tokens or a local `.css` theme ([style-tokens](../../emiljs/references/style-tokens.md)).

## Summary template

End every conversion with a short summary in this shape. Use real numbers, not the examples:

```md
Converted `talk.qmd` to `talk.md`: 11 slides (expected 11), `emiljs build` finished with no warnings.

**To do (4)**
- CHUNK_OUTPUT_MISSING, slides 3, 4, 5: the `forested-fit-augment`, `conf-mat` and `acc` outputs
- INLINE_CODE_REMOVED, slides 4, 5: `r hexes("yardstick")`
- ALT_TEXT_MISSING, slides 4, 8: images with no alt text
- SCROLLABLE, slide 10

**Check by eye**
- Slide 6 uses `class: center` for `.center`, which also centers the text horizontally
- Slide 7 footnote is now an aside

**Not carried over**
- `theme: [default, tidymodels.scss]` and `include-before-body: header.html`
- Transitions (slide 9)

Next: `emiljs dev talk.md`, then resolve the todos with `grep -n 'TODO(convert)' talk.md`.
```
