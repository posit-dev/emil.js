# Documentation site

The emil.js documentation site, built with [Quarto](https://quarto.org/) and published to GitHub Pages.

## Prerequisites

Unlike the rest of the repo, the docs site needs the [Quarto CLI](https://quarto.org/docs/get-started/) installed separately (it is not a pnpm dependency). The Node workspace must also be built first, because the pre-render step runs the emil.js CLI over the reference decks.

## Local development

```sh
# From the repo root: build the workspace so the CLI exists.
pnpm -r build

# Preview with live reload.
quarto preview docs/

# Or render once to docs/_site/.
quarto render docs/
```

## How it is built

- `_quarto.yml` configures the website (navbar, sidebar, theme).
- The `pre-render` step (`scripts/build-example-decks.mjs`) runs the emil.js CLI over `examples/reference-deck/*.md` and writes self-contained decks to `examples/decks/`, which the Examples page embeds via `<iframe>`.
- The **Editor** section (`editor/`) is the user guide for `@emiljs/editor-app`. It has its own sidebar in `_quarto.yml`, listed explicitly so the order is the reading order, and the other sections share a catch-all sidebar that lists only their own folders. Add a new editor page to both `project.render`'s folder (automatic) and the `editor` sidebar's `contents`.
- Build output (`_site/`, `.quarto/`) and the generated decks (`examples/decks/`) are git-ignored.

## Publishing

`.github/workflows/docs.yml` builds the workspace, renders the site, and publishes to the `gh-pages` branch on pushes to `main` that touch `docs/**` or `packages/**`.
