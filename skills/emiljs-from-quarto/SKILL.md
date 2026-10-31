---
name: emiljs-from-quarto
description: Convert a Quarto revealjs deck (a `.qmd` with `format: revealjs`) into an emil.js Markdown deck by editing the text, then verify it with `emiljs build`. Use when the user wants to migrate, port or convert Quarto or revealjs slides to emil.js, or mentions `##` headings as slides, `. . .` pauses, `.incremental`, `.absolute`, `{background-color=...}` or `format: revealjs`.
---

# Convert a Quarto revealjs deck to emil.js

A static text conversion. You read the `.qmd`, write an emil.js `deck.md`, and check it builds. emil.js shares Quarto's fenced-div and attribute syntax, so much of a deck copies over unchanged. The rest follows a fixed set of rules. This skill covers a single `.qmd`.

Write the deck itself with the `emiljs` skill's references: [core-syntax](../emiljs/references/core-syntax.md), [core-frontmatter](../emiljs/references/core-frontmatter.md), [layout-variants](../emiljs/references/layout-variants.md).

## When to Use

- Converting a Quarto revealjs `.qmd` into an emil.js deck
- Checking what in a Quarto deck will not carry over
- Not for: Marp, Slidev or reveal.js HTML decks, PowerPoint files, or Quarto websites and projects

## Quick Start

1. Read the YAML and note `slide-level`, `width`, `height`, `incremental`, `footer`, `slide-number`, `theme`.
2. Count the slides you expect before editing.
3. Write the document frontmatter, then convert section by section.
4. Leave a `TODO(convert)` marker for anything you cannot carry over. Do not drop content silently.
5. Run `emiljs build deck.md`, fix every warning, and check the slide count.
6. Give the user the summary.

Full procedure: [convert-workflow](references/convert-workflow.md).

**Verify**: `emiljs build deck.md --out dist` prints only its `Built ...` line (no warning lines), the number of `<section class="slide` in `dist/index.html` equals the count from step 2, and nothing from the leftover-syntax checklist remains. If the `emiljs` command is not installed, say the result is unverified and give the user the build command.

## Rules That Prevent Common Mistakes

- Only a `***` line starts a slide in emil.js. Quarto's `---` rule becomes `***`, and a heading never splits a slide, so you insert the `***` yourself before each slide-starting heading.
- Per-slide options move off the heading and into a `---` YAML block at the start of the slide. On the first slide, write the document block first (it needs at least one key), then the slide block.
- Never copy a bare `width` or `height` onto an image or block: they are reserved position attributes in percent and fail the build above 100. Convert pixel sizes with the canvas math in [convert-structure](references/convert-structure.md).
- Wrap anything you position in a fenced div, `::: {left=10 top=20 width=30}`. The attributes do nothing on a bare image.
- Quote YAML values that contain `#`: `background: "linear-gradient(#123, #456)"`, otherwise the rest of the line is read as a comment.
- Do not leave Quarto-only syntax behind (`. . .`, `.incremental`, `{background-...}`, `{.absolute}`): emil.js does not read it. Rewrite it as in [convert-content](references/convert-content.md).
- Every image needs real alt text. Quarto allows `![](x.png)`, so an empty alt is a todo, not something to invent.
- Do not invent syntax emil.js lacks. Check "Not supported yet" in [core-syntax](../emiljs/references/core-syntax.md).
- Do not run the user's R or Python code. Executed output cannot be reproduced from the source, so it becomes a todo.

## References

| Topic | Description | Reference |
|-------|-------------|-----------|
| Workflow | Ordered steps, slide counting, verification, leftover-syntax checks | [convert-workflow](references/convert-workflow.md) |
| Structure | YAML keys, title slide, slide breaks, per-slide options, canvas and pixel math | [convert-structure](references/convert-structure.md) |
| Content | Fragments (steps), columns, positioning, images, code chunks, footnotes, what copies unchanged | [convert-content](references/convert-content.md) |
| Unsupported | Todo kinds and how to resolve each, notes, summary template | [convert-unsupported](references/convert-unsupported.md) |

## Worked Examples

Each folder has a `before.qmd` and the `after.md` it converts to. They are built in a test, so they stay valid.

| Example | Shows |
|---------|-------|
| `examples/basics/` | Title slide, plain slides, one executable chunk |
| `examples/workshop/` | Section slide, chunks with options, columns, pauses, incremental lists, footnote, notes, `.absolute`, backgrounds, hidden slide, per-slide footer |
