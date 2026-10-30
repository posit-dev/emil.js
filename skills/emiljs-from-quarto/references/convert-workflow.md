# Workflow

The order matters: count first, convert in sections, verify last.

## 1. Read the YAML

Merge top-level keys with the `format: revealjs:` block (`format: revealjs` as a plain string means no options). Note:

| Key | Default | Used for |
|-----|---------|----------|
| `slide-level` | `2` | Which headings start a slide |
| `width`, `height` | `1050`, `700` | Canvas for pixel conversion and `aspect` |
| `incremental` | `false` | Whether every list steps |
| `footer`, `slide-number`, `logo` | none | `defaults:` in the new frontmatter |
| `title`, `subtitle`, `author`, `institute`, `date` | none | The title slide |
| `theme` | `default` | Reported, not converted unless it names a reveal theme |

Also read `execute:` and `knitr: opts_chunk:` (or `jupyter:`) for a deck-wide `echo: false`.

## 2. Count the slides you expect

Expected slides = the title slide (1 if `title` is set) + every heading at or above `slide-level` + every `---`, `***` or `___` rule that is not directly followed by a slide-level heading.

A rule followed by a slide-level heading is one break, not two. A rule followed by anything else (an image, a paragraph) starts an untitled slide.

Ignore headings and rules inside fenced code, inside the YAML block at the top, and headings inside a fenced div (a callout title such as `## Tip`, or a tabset's tab headings). Only top-level headings start slides. The commands below over-count in those cases, so check each match. The usual cause of a big over-count is a deck that shows Quarto source inside code fences (``grep -nE '^`{3,}' deck.qmd`` lists the fence lines, and a fence may be 3 to 5 backticks):

```sh
grep -nE '^#{1,2} ' deck.qmd
grep -nE '^(---|\*\*\*|___)[[:space:]]*$' deck.qmd
```

Write the expected number down. Use `^#{1}` for `slide-level: 1`. Count from the source, not from a render: Quarto removes `visibility="hidden"` slides from its own HTML, while emil.js keeps them (as `hidden: true`) and still counts them.

## 3. Write the frontmatter

Build the document block from [convert-structure](convert-structure.md). Do not carry over a key emil.js does not define: unknown keys fail the build.

## 4. Convert section by section

Work through the deck one section at a time (up to the next `#` heading, or about 20 slides) and run `emiljs build` after each section, whatever the deck size: some mistakes (a wrong colon count, a fence inside a div) only show in the built HTML. For each slide:

1. Put a `***` line before it (not before the first slide).
2. Move the heading's attributes into a slide YAML block ([convert-structure](convert-structure.md)).
3. Apply the in-slide rules ([convert-content](convert-content.md)).
4. Handle chunks and inline code ([convert-content](convert-content.md)), leaving todos ([convert-unsupported](convert-unsupported.md)).

## 5. Verify

```sh
emiljs build deck.md --out dist
```

- No warnings. A clean build prints only the single `Built ... -> ...` line, and each warning is an extra line with a code. Fix each one instead of ignoring it.
- The build does not check that referenced images and other files exist. List the paths the deck uses (`grep -noE '\]\(([^)]+)\)' deck.md`, plus `url(...)` and `src=`) and check them with `ls`. A file missing from the source folder is a note for the summary, not a conversion error.
- Open the built HTML for stray markup: `grep -n '<pre><code>:::' dist/index.html` finds a code fence that broke a div.
- The `<section class="slide` count in `dist/index.html` equals the expected count (`grep -c '<section class="slide' dist/index.html`). A hidden slide still counts.
- Leftover Quarto syntax is gone:

```sh
grep -nE '^\. \. \.|\.incremental|\.nonincremental|\{[^}]*(background-|visibility=|auto-animate|transition=)|\.absolute|\.r-(stack|hstack|vstack|stretch|fit-text)' deck.md
```

(Matches inside a code fence or a `TODO` comment are fine.)

- List the todos: `grep -n 'TODO(convert)' deck.md`.
- Overflow, when a browser is available: `emiljs build deck.md --check`. The canvas and base font differ from Quarto's, so some slides may need splitting or a smaller `style: { font-size }`.

## 6. Report

Give the user the summary from [convert-unsupported](convert-unsupported.md): slide count, todos by kind with slide numbers, approximations to look at, and unmapped YAML and theme files. Finish with the preview command, `emiljs dev deck.md`.

## Output file

Write `deck.md` next to the `.qmd` unless asked otherwise, and never overwrite an existing file without asking. Keep relative asset paths valid: if the output moves to another folder, rewrite them.
