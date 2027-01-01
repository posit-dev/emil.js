# emil.js

An accessible-by-default HTML slides library: Markdown in, static HTML out. Static-first (content and print are plain HTML+CSS; deck-mode JS is progressive enhancement), print/PDF first-class, accessible and international by default, with one HTML contract behind many front-ends (CLI, React, and a planned Quarto format).

## Never do (without asking first)

- Push a `v*` tag: `embed-release.yml` publishes a public GitHub release on any `v*` tag.
- Push the local-only `feature/emiljs-format` branch in `~/Github/quarto-cli`, open a PR for it, post a quarto-web PR, or comment on a quarto-cli issue or discussion. See `implementation/QUARTO-FORMAT.md`.
- Touch the `allowBuilds` / `minimumReleaseAgeExclude` entries in `pnpm-workspace.yaml`.
- Hand-edit generated output (see Gotchas).

## Toolchain

- **pnpm 11.3.0, Node ≥24, TypeScript `^5.9`** (deliberately not TS 7.x: `typescript-eslint` and tsup's dts plugin crash on the native compiler).
- Vitest (unit), tsup (library builds), eslint flat + prettier, Playwright (browser gates).

## Common commands

```sh
pnpm install
pnpm build           # pnpm -r build: all packages (dependency order)
pnpm test            # pnpm -r test: unit tests (runs BEFORE build, so deps resolve from source)
pnpm lint
pnpm typecheck
pnpm format          # prettier --write
pnpm format:check
pnpm --filter @emiljs/core test                       # one package's tests
pnpm --filter @emiljs/core exec vitest run test/x.test.ts   # one test file
```

Keep `pnpm typecheck`, `pnpm test`, `pnpm lint`, `pnpm build` and `pnpm format:check` green before pushing. Run prettier from the repo root, never from inside a package.

## Packages (`packages/*`)

| Package                | Purpose                                                                                                                                       |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `@emiljs/contract`     | Markup contract, JSON Schemas, conformance fixtures                                                                                           |
| `@emiljs/core`         | Markdown parser + emitter + base CSS                                                                                                          |
| `@emiljs/runtime`      | Deck-mode JS enhancement (ships an ESM API + standalone IIFE)                                                                                 |
| `@emiljs/cli`          | Build + dev server + export; `emiljs` binary                                                                                                  |
| `@emiljs/themes`       | Token cascade, bundled themes, class vocabulary                                                                                               |
| `@emiljs/react`        | React renderer onto the same contract                                                                                                         |
| `@emiljs/editor`       | Direct-manipulation WYSIWYG layer above the React renderer (selection, property edits, drag/resize, in-place text); writes back through the parser to clean `.md` diffs |
| `@emiljs/editor-app`   | The canvas-based slide editor app (Tauri) assembling `@emiljs/editor`'s building blocks; has its own `CLAUDE.md`                              |
| `@emiljs/ai`           | AI authoring skills: discrete, schema-checked operations over the parser that emit reviewable diffs                                           |
| `@emiljs/ext-shiki`    | The built-in `shiki` extension (`highlightCode`), configured by the deck's `shiki` entry in `extensions:`                                     |
| `@emiljs/ext-katex`    | The built-in `katex` extension (`renderMath`, MathML output), always on in the CLI, the editor and the embedded build                         |
| `@emiljs/ext-graphviz` | The built-in `graphviz` extension: a `dot` fence drawn as an accessible inline SVG at build time (opt-in, `extensions: [graphviz]`)           |
| `@emiljs/extension`    | Types and `defineExtension` for extensions (dependency-free); the registry that composes them is `createExtensionRegistry` in `@emiljs/core` |

## Gotchas (see `implementation/CONVENTIONS.md` for the full list)

- **Tests run before build**, so each package aliases its `@emiljs/*` deps to source in `vitest.config.ts` and `tsconfig.json` `paths` (subpath aliases before the bare specifier). Tests that need built `dist` guard with `describe.skipIf(...)` and run in the post-build `gates` CI job.
- **`@emiljs/runtime`** must contain no `@emiljs/core` runtime code (core is `import type` only), enforced by eslint + a post-build bundle-content test.
- **Do not rely on the `emiljs` bin inside a workspace build script** (not on `PATH` under `pnpm -r build` in CI): call `@emiljs/cli`'s `build()` API directly.
- **Do not hand-edit generated output**: `packages/contract/fixtures/**` (regenerate via its generator) is prettier-ignored; theme schema JSON is generated too; `skills/emiljs/references/theme-vocabulary.md` is generated (see `skills/CLAUDE.md`).
- The theme token bridge is a load-bearing 1:1 rule (`$emiljs-<stem>` ↔ `style:` key `<stem>` ↔ `--emiljs-<stem>`); a divergence lint enforces it. `src/tokens.ts` in `@emiljs/themes` is the source of truth.
- **Identical output through emil.js and Quarto's `format: emiljs` is a hard rule**: one engine, and it lives here. Details in `implementation/QUARTO-FORMAT.md`.

Area-specific rules live in nested `CLAUDE.md` files that load when you work there: `skills/`, `docs/editor/`, `packages/editor-app/`, `examples/showcase-deck/`.

## Docs must ship with the change

Docs go stale when they are treated as a follow-up. Landing a feature, fixing a user-visible bug, or closing an issue means updating the docs **in the same PR**. Before opening a PR, walk this table against your diff, and say in the PR description which rows you touched and which you judged not to apply.

| If the change is...                                                               | Update                                                                                                          |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Any feature or issue closure                                                      | `implementation/STATUS.md`: add a `**<Title> (done, closes #N):**` entry in the established style (what changed, any non-obvious design call) |
| Tracked as pending in the roadmap                                                 | `implementation/ROADMAP.md`                                                                                     |
| A new or changed contract letter                                                  | `packages/contract/SPEC.md`                                                                                     |
| A new author-facing Markdown/frontmatter construct (letter, token, class, variant, key) | `examples/showcase-deck/deck.md` (a slide, or the "Deliberately not demonstrated here" list), the skill pack per `skills/GENERATION.md`, and the user docs in `docs/guide/` and `docs/reference/` |
| A new or changed editor action, gesture, shortcut, or toolbar control             | `docs/editor/` (and screenshots), the command registry or `gestures.ts`, and `packages/editor-app/README.md`    |
| A new or changed CLI flag, config option, or extension API                        | The package `README.md` and the matching page under `docs/`                                                     |
| Any user-facing behavior change in a package                                      | That package's `README.md`                                                                                      |
| A change `skills/emiljs-from-quarto/` handles by approximation                    | Its references and `examples/`                                                                                  |

Not every change touches every row, so judge which apply, but don't skip one just because the code change is the "real" work. If a doc you read while working is wrong, fix it in the same PR even when it's outside the feature.

## Docs site (`docs/`)

Built with **Quarto 2** (`q2`, the Rust rewrite; it does not build with Quarto 1), pinned to 2.0.56 in `docs.yml` (a separate install, not a pnpm dependency; install steps in `docs/README.md`). Build the workspace first, since the pre-render steps run the CLI and read its command definitions. `q2 preview docs/` to develop (pre-render scripts run once at start); see `docs/README.md`. The site is dark only and styled from one file, `docs/theme.scss`; marketing pages are raw HTML under a `.mk` wrapper. Two reference pages are generated at pre-render from source (`reference/cli.qmd` from `createCli()` and `ERROR_CODES`, `reference/frontmatter.qmd` from the JSON Schemas), so a new CLI flag, error code or frontmatter key needs its prose added beside the generator (`docs/scripts/lib/*-text.mjs`) or a coverage test fails. To show a running deck inline in a page, use the `{{< deck-live deck="<name>" >}}` shortcode (`docs/_extensions/deck-live/`; the deck must be listed in `docs/scripts/build-example-decks.mjs`; see `docs/README.md`). A post-render step links code samples to those pages. The sidebar is written out by goal in `_quarto.yml`, so a new page must be added there. `node docs/scripts/check-site.mjs` checks the rendered site in a browser. The **Editor** section (`docs/editor/`) is the "Edit visually" part of the sidebar and its shortcut and gesture tables are generated by the pre-render step. Output (`_site/`, `.quarto/`) and generated pages and decks are git-ignored. Publishes to GitHub Pages via `.github/workflows/docs.yml`.

**Re-render after every docs change.** Each time you finish a piece of work on the docs site (a page edit, a style change, a new page, a sidebar tweak), re-render with Quarto 2 before reporting it done, so the rendered output matches the source and any render errors surface right away. Use `q2 render docs/` (or leave `q2 preview docs/` running, which re-renders on save). Expect a few hundred `Q-2-9` warnings about inline HTML; they are harmless, anything else is not. Report any render failure instead of glossing over it.

## Workflow & conventions

- Branch off `main`, implement one phase, keep checks green, verify a clean `pnpm install --frozen-lockfile`, push, open a PR. The maintainer merges between phases.
- **Commit messages** use conventional-commit prefixes matching the existing history (e.g. `feat(react): ...`, `docs: ...`).
- Design rationale lives in `DESIGN-emil-js.md`; the normative contract in `packages/contract/SPEC.md`; build status in `implementation/STATUS.md`; the roadmap in `implementation/ROADMAP.md`.
- **When opening a GitHub issue with `gh issue create`, always label it** (e.g. `gh issue edit <n> --add-label "bug,area:editor"`): at least a type label (`bug`, `enhancement`, `documentation`, `question`) and the relevant `area:*` label(s) from `gh label list`. Before filing, search for an existing issue first (`gh issue list --search "..."`); if a near-duplicate exists, don't file a new one.
