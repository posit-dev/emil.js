# Documentation site

The emil.js documentation site, built with [Quarto 2](https://github.com/quarto-dev/q2) (`q2`, the Rust rewrite of Quarto) and published to GitHub Pages. The site does not build with Quarto 1: `_quarto.yml` declares `quarto-required: '^2'`.

## Prerequisites

Unlike the rest of the repo, the docs site needs `q2` installed separately (it is not a pnpm dependency). CI renders with **q2 2.0.56** (pinned in `.github/workflows/docs.yml`); use the same version locally, because the theme overrides and the post-render link script depend on its markup. Install it with the installer from that tag, which checks the archive's checksum and minisign signature (`brew install minisign` first):

```sh
curl -fsSL https://raw.githubusercontent.com/quarto-dev/q2/v2.0.56/install.sh | bash -s -- --version v2.0.56
```

That puts `q2` in `~/.local/bin`. The Node workspace must also be built first, because the pre-render steps run the emil.js CLI and read its command definitions.

## Local development

```sh
# From the repo root: build the workspace so the CLI exists.
pnpm -r build

# Preview with live reload. Pre-render scripts run once, when the preview
# starts, so restart it to regenerate the reference pages and example decks.
q2 preview docs/

# Or render once to docs/_site/, then check the result in a browser.
q2 render docs/
node docs/scripts/check-site.mjs            # add --shots <dir> to save screenshots
```

A render prints a few hundred `Q-2-9` warnings ("HTML element converted to raw HTML") for the inline `<kbd>` and similar tags in the prose. The output is correct; read past them for the warnings that matter.

Things Quarto 2 is stricter about than Quarto 1, so that new pages do not trip over them:

- Put a blank line after a `{{< deck-live >}}` shortcode, or its output is dropped.
- Write a bracket or quote inside inline HTML as a character reference (`<kbd>Cmd/Ctrl+&#93;</kbd>`), or the page fails to parse.
- Give a heading an explicit id (`## Title {#title}`) when other pages link to it and its text has punctuation, since Quarto 2 and Quarto 1 derive different ids from it.
- Links inside generated raw HTML must point at `.html`, not `.qmd` (the generators do this).

## How it is built

The site is dark only, in the look of the design mockup, and is still plain Quarto: `_quarto.yml` configures the website, and everything else is a theme, some generated pages and two scripts.

- **Theme.** `theme.scss` is the one place for styling: the dark colors, Quarto's navbar, sidebar, "on this page" list, callouts, code blocks and tables restyled, and the marketing components, which are scoped under a `.mk` wrapper so they cannot leak into Quarto's own markup. Code highlighting uses a palette Quarto 2 ships (`highlight-style` in `_quarto.yml`), since it does not take a custom `.theme` file. Keep custom rules in `theme.scss` and avoid `!important` so a Quarto upgrade is easy to test.
- **Marketing pages.** `index.qmd`, `features.qmd`, `how-it-works.qmd`, `editor.qmd`, `packages.qmd` and `docs.qmd` (the docs landing) are raw HTML inside a `.mk` div, with `page-layout: custom`. Check every claim in them against the repo.
- **Docs pages.** `guide/`, `editor/`, `frontends/`, `reference/` and `examples/` are ordinary `.qmd` pages. The sidebar is organised by goal and written out in `_quarto.yml`, so a new page has to be added there.
- **Pre-render steps** (`scripts/`, run in order by Quarto):
  - `build-hero-deck.mjs` builds `hero-deck/deck.md` into `assets/hero-deck/`, which the home page embeds in an iframe.
  - `build-cli-reference.mjs` writes `reference/cli.qmd` from `createCli()` in `@emiljs/cli` (its commands, options and defaults) and the exported `ERROR_CODES`. The prose a definition cannot hold (summaries, synopses, examples, notes) is in `scripts/lib/cli-reference-text.mjs`.
  - `build-frontmatter-reference.mjs` writes `reference/frontmatter.qmd` from the contract's JSON Schemas, with prose in `scripts/lib/frontmatter-reference-text.mjs`.
  - `build-example-decks.mjs` runs the CLI over `examples/reference-deck/*.md` and writes self-contained decks to `examples/decks/`, which the Examples page embeds via `<iframe>`.
  - `build-editor-embed.mjs` builds the real editor (`@emiljs/editor-app`, `vite build --mode docs`, relative base) into `examples/editor/`, which the Editor and home pages embed with the `{{< editor-live >}}` shortcode (same extension as `deck-live`, same frame styles; only `title`, `hint` and `ratio` are options). It replaced a hand-written simulation, so the demo can no longer drift from the app.
  - `check-theme-recipes.mjs` builds every theme in the Writing a theme guide.
  - `build-editor-shortcuts.mjs` writes the shortcut and gesture tables for the editor guide from the editor app's own tables.
- **Inline live decks (`deck-live` shortcode).** To show a running deck in a docs page, in a window-style frame with a "Live deck" title bar, write `{{< deck-live deck="first" label="built from the Markdown above" title="Accessible iframe title" >}}` (only `deck` is required; `hint` overrides the right-hand hint). The shortcode is `_extensions/deck-live/` and its styles are `.deck-live*` in `theme.scss`. It embeds `examples/decks/<deck>/index.html`, so the deck has to be built first: add `{ name: '<deck>', path: join(docsDir, '<dir>/deck.md') }` (a source in `docs/`) or `{ name, file }` (a source in `examples/reference-deck/`) to the `decks` list in `scripts/build-example-decks.mjs`. The Getting started page does this with `first-deck/deck.md`; keep a Markdown sample on the page in step with its source file. Use this rather than a bare `<iframe>`, including on the Examples page.
- **Post-render step.** `link-code-references.mjs` adds the hover-only links: `emiljs <command>` and its flags in code, and YAML keys in samples, link to their rows on the two reference pages. Put `data-no-link` on an element to opt out. Its rewriting is covered by `packages/cli/test/link-code-references.test.ts`.
- **Guards.** `packages/cli/test/cli-reference.test.ts` and `packages/contract/test/frontmatter-reference.test.ts` fail when a command, option, error code or schema key is missing from a generated page, or the prose names one that no longer exists. Add the missing prose rather than loosening the test. `scripts/check-site.mjs` is the browser gate described above.
- The generated pages, the hero deck, the example decks, the shortcut tables and the build output (`_site/`, `.quarto/`) are git-ignored.

## Screenshots in the editor guide

The pictures in `editor/` (`editor/images/*.png`) are generated by a Playwright run against the real editor, then **committed**, so the docs build needs no browser and changes show up in PR review.

```sh
# Needs the workspace built and Chromium (pnpm exec playwright install chromium).
pnpm docs:shots
```

- The shots live in `packages/editor-app/docs-shots/` (`*.shots.ts`, with helpers in `lib.ts`). They drive a docs-mode build of the app (`vite build --mode docs`) whose starter deck is `docs-shots/deck/deck.md`, so the images never depend on the showcase deck. Each image has a name in `docs-shots/manifest.ts`.
- Annotations (the numbered badges) are drawn over the live page, anchored to elements rather than pixel positions, so they follow the UI when it changes. A page's text carries the matching numbered legend.
- `docs-shots/sync.mjs` copies a run's output into `editor/images/`, replacing an image only when its pixels really changed (and stripping and compressing what it writes), so re-running on an unchanged UI leaves `git status` clean.
- **Generate the images on your own machine and commit the changed ones.** CI never writes them (macOS and Linux render fonts differently, so a pixel comparison there would be flaky). The `gates` job runs the shots into a temp directory so a broken selector fails the PR, and `pnpm --filter @emiljs/editor-app test` checks that every shot is committed, every image a page shows exists, and every image has alt text.
- Changing a part of the editor UI that a picture shows means rerunning `pnpm docs:shots` and committing the result.

## Publishing

`.github/workflows/docs.yml` builds the workspace, renders the site with `q2`, and publishes it with `q2 publish gh-pages` to the `gh-pages` branch on pushes to `main` that touch `docs/**` or `packages/**`.
