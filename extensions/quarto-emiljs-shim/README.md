# quarto-emiljs-shim

A deliberately tiny experiment, **not** the real Quarto integration. Stage 5 (`quarto-emiljs`) is a native `format: emiljs` built from a template plus Lua filters that map Pandoc's structure onto the [emil.js contract](../../packages/contract/SPEC.md). This shim skips all of that. It exists to answer two questions: can computed output (a matplotlib plot, a computed value) flow into a conformant emil.js deck today, and does an interactive Vega/Altair chart behave better here than in Quarto's reveal.js format?

Answer to both: yes. In particular, reveal.js scales slides with `transform: scale`, which throws off Vega's pointer math ([quarto-dev/quarto-cli#2891](https://github.com/quarto-dev/quarto-cli/issues/2891)); emil.js scales with `zoom`, so a brush selection tracks the cursor.

## How it works

`emiljs-quarto.mjs` runs a two-pass pipeline:

1. **Quarto executes the document** (`quarto render deck.qmd --to gfm`), running the code chunks and emitting plain CommonMark plus figure PNGs under `<stem>_files/`.
2. **The shim bends that Markdown back onto emil.js's contract**: it drops the `# <title>` H1 Quarto injects, converts pandoc's normalized `------` thematic rules back to `***` (emil.js splits slides on `***`, never `---`), and re-attaches the YAML frontmatter the gfm writer strips. Interactive HTML widgets (an Altair/Vega chart) are pulled out before the build and re-injected verbatim into the built HTML afterwards, because they do not survive the Markdown round-trip (gfm entity-encodes their newlines as `&#10;`, and decoding lets the Markdown parser re-read the indented JS as a code block).
3. **`@emiljs/cli` builds the deck** from the massaged `*.emiljs.md` file. With `--self-contained`, static plots are inlined as base64.

## Decks

- `deck.qmd` — a static matplotlib plot plus a computed value.
- `altair-deck.qmd` — an interactive Altair brush selection (loads Vega from the jsdelivr CDN, so it needs network access to render).

## Usage

Requires the [Quarto CLI](https://quarto.org/) and a Python environment with `matplotlib`, `numpy`, `altair`, and `vega_datasets`. Build the workspace first so the CLI exists (`pnpm -r build`).

```sh
node extensions/quarto-emiljs-shim/emiljs-quarto.mjs \
  extensions/quarto-emiljs-shim/deck.qmd
# -> extensions/quarto-emiljs-shim/dist/index.html
```

Pass through your own `emiljs build` flags after the input:

```sh
node emiljs-quarto.mjs deck.qmd --out dist --self-contained
```

## Why it is a shim, not the integration

- Relies on Quarto normalizing all thematic breaks to dashes, then blanket-converting them to `***`, so a genuine content `---` rule inside a slide would become a slide break.
- No Lua mapping of Quarto features (columns, callouts, incremental, speaker notes) onto emil.js semantics.
- Two-pass, writing a temporary `*.emiljs.md`, rather than a native `format: emiljs` a user selects in the frontmatter.

Generated artifacts (`<stem>.md`, `<stem>.emiljs.md`, `<stem>_files/`, `dist/`, `*-dist/`) are throwaway and git-ignored.
