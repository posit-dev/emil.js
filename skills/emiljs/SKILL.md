---
name: emiljs
description: Create, edit and build accessible HTML slide decks with emil.js, a Markdown-in, static-HTML-out slides library with PDF/PNG/PPTX export. Use when writing or editing an emil.js deck (a Markdown file with slides separated by `***`), choosing layouts, classes, variants or style tokens, fixing accessibility or language/direction problems in a deck, or running `emiljs build`, `dev` and `export`.
---

# emil.js: slides from Markdown

Static-first slide decks. One Markdown file becomes one HTML contract that works as a scrolling page, a one-slide-at-a-time deck, and print/PDF. Slides live on a fixed-size canvas (1280px wide basis), so a position or size means the same thing at every viewport and in print.

## When to Use

- Writing a new deck from an outline, or editing an existing `deck.md`
- Picking a layout (`variant`), placement classes, or colors/fonts (`style:` tokens)
- Making a deck accessible (alt text, headings, language, direction) or translating it
- Building, previewing, or exporting (`emiljs build | dev | export`)

## Quick Start

```bash
emiljs dev deck.md                         # live-reload server
emiljs build deck.md --out dist            # static HTML
emiljs export deck.md --format pdf         # also png, pptx (needs a local Chrome)
```

**Verify**: after `emiljs build`, check the output has no warnings and `dist/index.html` exists. Warnings are printed with a code such as `MATH_INVALID` or `HIGHLIGHT_LANG_UNAVAILABLE`; fix them rather than ignoring them.

## Basic Syntax

```md
---
title: My talk
theme: default
lang: en
---

# First slide

A paragraph.

***

---
variant: section
---

# Second slide, with per-slide frontmatter

***

## Third slide

- Bullet
- Another bullet
```

- `***` on its own line separates slides (never `---`; `---` only fences YAML)
- The first `---` fenced YAML block at the top of the file is the document frontmatter
- A `---` fenced YAML block at the start of a slide is that slide's frontmatter. For the first slide, write the document block first, then the slide block, or the slide block is read as the document's
- Slide ids are positional (`s1`, `s2`, ...) and renumber when slides are reordered

## Rules That Prevent Common Mistakes

- Prefer vocabulary over raw CSS: `class`, `variant`, and `style:` tokens first. They survive theme changes, print and export, and pass `--sanitize`. When the vocabulary cannot express what is needed, use a local theme CSS file (`theme: [dark, ./brand.css]`) for look and feel, or raw HTML with an inline `style=` for a one-off. Raw HTML and inline styles only work in trusted builds: `--sanitize` strips them.
- Every image needs real alt text: `![A bar chart of sales by quarter](assets/sales.png)`. Use empty alt (`![](assets/rule.svg)`) only for purely decorative images.
- Keep one `#` or `##` heading per slide, and do not skip heading levels.
- Set `lang` on the deck, and `lang`/`dir` on any slide in another language.
- Check `class`, `variant` and `style:` names against [theme-vocabulary](references/theme-vocabulary.md): it is generated from the source and lists every bundled name.
- Content must fit the slide: the canvas is a hard box and overflow is clipped. If a slide overflows, split it or shorten the text.

## Core References

| Topic | Description | Reference |
|-------|-------------|-----------|
| Markdown syntax | Slides, blocks, attributes, fenced divs, tables, lists, figures | [core-syntax](references/core-syntax.md) |
| Frontmatter | Every document and per-slide key, with defaults | [core-frontmatter](references/core-frontmatter.md) |
| CLI | build, dev, export, grammar, flags | [core-cli](references/core-cli.md) |
| Extensions | `extensions:` list, built-ins (Shiki, KaTeX, Graphviz `dot` diagrams), writing one (`defineExtension`), `--no-extensions`, trust | [core-extensions](references/core-extensions.md) |
| Export | PDF, PNG, PPTX, self-contained, social cards | [core-cli](references/core-cli.md) |

## Feature Reference

### Layout and Styling

| Feature | Usage | Reference |
|---------|-------|-----------|
| Layout variants | `variant: title`, `section`, `content`, `statement`, `media` | [layout-variants](references/layout-variants.md) |
| Placement classes | `class: top-right`, `center`, `bleed-left`, ... | [layout-variants](references/layout-variants.md) |
| Columns and rows | `::: {.columns}` with `::: {.column width=30}` | [layout-columns-rows](references/layout-columns-rows.md) |
| Free positioning | `{left=5 top=15 width=40 height=30 rotate=-12}` | [layout-positioning](references/layout-positioning.md) |
| Backgrounds | `background: url(...)`, `background-position`, `background-size`, `background-video`, `background-iframe` | [core-frontmatter](references/core-frontmatter.md) |
| Style tokens | `style: { header-color: "#7c3aed", font-size: 1.55% }` | [style-tokens](references/style-tokens.md) |
| Themes | `theme: dark`, a local `.css`, an npm package, or a list | [style-tokens](references/style-tokens.md) |
| Fonts | `fonts:` with `.woff2` files or `provider: google` | [style-tokens](references/style-tokens.md) |
| Full name lists | Classes, variants, tokens, fallbacks, bundled themes | [theme-vocabulary](references/theme-vocabulary.md) |

### Content

| Feature | Usage | Reference |
|---------|-------|-----------|
| Code highlighting | fenced blocks, the `shiki` entry in `extensions:` (`style`, `langs`, `aliases`) | [code-highlighting](references/code-highlighting.md) |
| Math | `$x^2$` and `$$ ... $$` (KaTeX, MathML) | [core-syntax](references/core-syntax.md) |
| Underline, color, highlight | `[text]{style="color: red"}` bracketed span, any CSS property | [core-syntax](references/core-syntax.md) |
| Steps | `{.step}` and `{.step at=2}` stepped reveal in deck mode | [core-steps](references/core-steps.md) |
| Multi-step and gates | `{.step count=3}`, `{.step reveal=none}`, `{.step for="#x"}` | [core-steps](references/core-steps.md) |
| Style by step state | `[data-emiljs-step-state="before"]` and `current` in CSS | [core-steps](references/core-steps.md) |
| Step effects | `{.step .fade}`, `{.step .highlight-current}` | [core-steps](references/core-steps.md) |
| Play a video clip on a step | `::: {.step for="#v" data-step-start=2 data-step-end=6}` | [core-steps](references/core-steps.md) |
| Link to a step | `#s3/2` opens slide 3 at step 2 | [core-steps](references/core-steps.md) |
| Script on steps | `deck.steps.define({ match, apply(member, state, ctx) })` | [steps-behaviors](references/steps-behaviors.md) |
| Image captions | image paragraph, then a `{.caption}` paragraph | [core-syntax](references/core-syntax.md) |
| Raw HTML | a fence with the info string `{=html}` | [core-syntax](references/core-syntax.md) |
| Placeholders | `{placeholder="Click to add a title"}` | [core-syntax](references/core-syntax.md) |
| Footer, date, slide number, logo | `defaults:` with `footer`, `date`, `slide-number`, `logo` | [core-frontmatter](references/core-frontmatter.md) |
| Hide a block or slide | `{hidden=true}`, slide `hidden: true` | [core-syntax](references/core-syntax.md) |
| Decks the editor also edits | what the editor writes (`left`/`top`, `locked=true`, `hidden=true`, ...), what to keep, `deck-copy.md` conflicts | [editor-roundtrip](references/editor-roundtrip.md) |

### Accessibility and Language

| Feature | Usage | Reference |
|---------|-------|-----------|
| Accessible authoring | alt text, headings, contrast, reading order, logo alt | [a11y-authoring](references/a11y-authoring.md) |
| Languages and direction | `lang`, `dir: rtl`, `writing-mode: vertical-rl` | [i18n-authoring](references/i18n-authoring.md) |
| Translating a deck | what to translate and what to leave verbatim | [i18n-authoring](references/i18n-authoring.md) |

## Workflow for Drafting a Deck from an Outline

1. Write the document frontmatter (`title`, `lang`, `theme`, `defaults:` for footer and slide number).
2. One slide per outline point. Start with a `variant: title` slide, use `variant: section` for part dividers.
3. Add alt text to every image as you write it.
4. Use `.columns` for side-by-side content rather than absolute positioning.
5. Run `emiljs build` and fix every warning.
6. Open `emiljs dev` and check each slide fits the canvas.

## Resources

- Repository: https://github.com/EmilHvitfeldt/emil.js
- Normative HTML contract: `packages/contract/SPEC.md`
- A deck that shows every construct: `examples/showcase-deck/deck.md`
