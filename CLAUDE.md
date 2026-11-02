# emil.js

An accessible-by-default HTML slides library: Markdown in, static HTML out. Static-first (content and print are plain HTML+CSS; deck-mode JS is progressive enhancement), print/PDF first-class, accessible and international by default, with one HTML contract behind many front-ends (CLI, React, and a planned Quarto format).

## Toolchain

- **pnpm 11.3.0, Node ≥24, TypeScript `^5.9`** (deliberately not TS 7.x: `typescript-eslint` and tsup's dts plugin crash on the native compiler).
- Vitest (unit), tsup (library builds), eslint flat + prettier, Playwright (browser gates).
- Do not touch the `allowBuilds` / `minimumReleaseAgeExclude` entries in `pnpm-workspace.yaml`.

## Common commands

```sh
pnpm install
pnpm -r build        # build all packages (dependency order)
pnpm -r test         # unit tests (runs BEFORE build, so deps resolve from source)
pnpm -r lint
pnpm -r typecheck
pnpm format          # prettier --write
pnpm format:check
```

Keep `pnpm -r {typecheck,test,lint,build}` + `pnpm format:check` green before pushing.

## Packages (`packages/*`)

| Package            | Purpose                                             |
| ------------------ | --------------------------------------------------- |
| `@emiljs/contract` | Markup contract, JSON Schemas, conformance fixtures |
| `@emiljs/core`     | Markdown parser + emitter + base CSS                |
| `@emiljs/runtime`  | Deck-mode JS enhancement (ships an ESM API + standalone IIFE) |
| `@emiljs/cli`      | Build + dev server + export; `emiljs` binary        |
| `@emiljs/themes`   | Token cascade, bundled themes, class vocabulary     |
| `@emiljs/react`    | React renderer onto the same contract               |
| `@emiljs/ext-shiki` | The built-in `shiki` extension (`highlightCode`), configured by the deck's `shiki` entry in `extensions:` |
| `@emiljs/ext-katex` | The built-in `katex` extension (`renderMath`, MathML output), always on in the CLI, the editor and the embedded build |
| `@emiljs/ext-graphviz` | The built-in `graphviz` extension: a `dot` fence drawn as an accessible inline SVG at build time (opt-in, `extensions: [graphviz]`) |
| `@emiljs/extension` | Types and `defineExtension` for extensions (dependency-free); the registry that composes them is `createExtensionRegistry` in `@emiljs/core` |

## Gotchas (see `implementation/CONVENTIONS.md` for the full list)

- **Tests run before build**, so each package aliases its `@emiljs/*` deps to source in `vitest.config.ts` and `tsconfig.json` `paths` (subpath aliases before the bare specifier). Tests that need built `dist` guard with `describe.skipIf(...)` and run in the post-build `gates` CI job.
- **`@emiljs/runtime`** must contain no `@emiljs/core` runtime code (core is `import type` only), enforced by eslint + a post-build bundle-content test.
- **Do not rely on the `emiljs` bin inside a workspace build script** (not on `PATH` under `pnpm -r build` in CI) — call `@emiljs/cli`'s `build()` API directly.
- **Do not hand-edit generated output**: `packages/contract/fixtures/**` (regenerate via its generator) is prettier-ignored; theme schema JSON is generated too.
- The theme token bridge is a load-bearing 1:1 rule (`$emiljs-<stem>` ↔ `style:` key `<stem>` ↔ `--emiljs-<stem>`); a divergence lint enforces it. `src/tokens.ts` in `@emiljs/themes` is the source of truth.
- **`examples/showcase-deck/deck.md`** is the canonical "show everything" tech-demo/debugging deck (issue #250) and doubles as `@emiljs/editor-app`'s default `tauri dev` deck (imported via a Vite `?raw` import in `src/App.tsx`, not duplicated). Whenever a new author-facing Markdown/frontmatter construct lands (a new `SPEC.md` letter, token, class, or variant), add a slide demonstrating it here, or add it to the "Deliberately not demonstrated here" list if it's still unimplemented.
- **`skills/emiljs/`** is the agent skill pack (issue #435): a `SKILL.md` index plus `references/` for coding agents. Whenever a new author-facing construct lands (a frontmatter key, class, variant, token, or Markdown syntax), update it in the same PR as the showcase deck, following the checklist in `skills/GENERATION.md`. `references/theme-vocabulary.md` is generated: after changing `packages/themes/src/tokens.ts` run `UPDATE_SKILL_PACK=1 pnpm --filter @emiljs/themes exec vitest run test/skill-pack.test.ts`. The `skill-pack` test fails when it is stale or when a schema key is missing from `core-frontmatter.md`. A second pack, **`skills/emiljs-from-quarto/`** (issue #500), teaches an agent to convert a Quarto revealjs `.qmd`; when a construct it handles by approximation or a todo becomes supported (footnotes, `.incremental`, line highlighting, auto-animate, ...), update its references and `examples/` in the same PR (`packages/cli/test/skill-from-quarto.test.ts` builds the examples).
- **`docs/editor/`** is the editor's user guide (issue #533), the **Editor** section of the docs site. Whenever an editor action, pointer gesture, keyboard shortcut or toolbar control lands, update the page it belongs to in the same PR, following the rules there: say which modifier keys change it, and verify the claim in the running app. A key goes in the command registry (`packages/editor-app/src/shortcuts/registry.ts`), and a pointer gesture or a modifier on one is a row in `src/shortcuts/gestures.ts`; the guide's Shortcuts and gestures page and the in-app cheat sheet are generated from those two tables, so do not retype them. If a screenshot shows the UI you changed, rerun `pnpm docs:shots` and commit the changed images in `docs/editor/images/` (screenshots are generated by Playwright from a docs deck, `packages/editor-app/docs-shots/`, and committed; generate them on a dev machine, CI never writes them, and `sync.mjs` leaves an unchanged image alone). A new screenshot needs a name in `docs-shots/manifest.ts` and alt text where a page shows it (`test/docsShots.test.ts` enforces both). Run prettier from the repo root, never from inside a package, or it reformats the `.md` decks that `.prettierignore` protects.
- **If the user is running `@emiljs/editor-app` in dev mode** and asks something like "what slide am I on", "look at the current slide", or "screenshot the editor" — before saying you have no visual access, check `curl http://127.0.0.1:4319/state` first. If it responds, the dev introspection server (issue #253, `packages/editor-app/README.md`'s "Dev-mode introspection" section) is live: `/state` gives navigation/document state (including `currentSlideMarkdown`, the current slide's own text) and `/screenshot/slide`/`/screenshot/window` give PNGs. It only exists when the app was launched with `EMILJS_EDITOR_INTROSPECT=1 pnpm --filter @emiljs/editor-app tauri dev`; a non-responsive curl just means that env var wasn't set for this session, not that the feature is broken.

## Docs site (`docs/`)

Built with **Quarto** (a separate install, not a pnpm dependency). Build the workspace first, since the pre-render step runs the CLI over the reference decks. The **Editor** section (`docs/editor/`) has its own sidebar in `_quarto.yml`: add a new page to that sidebar's `contents`. Its shortcut and gesture tables are generated by the pre-render step from the editor app's own tables. `quarto preview docs/` to develop; see `docs/README.md`. Output (`_site/`, `.quarto/`) and generated decks (`examples/decks/`) are git-ignored. Publishes to GitHub Pages via `.github/workflows/docs.yml`.

## Quarto format work (a local quarto-cli branch)

`format: emiljs` is being built into quarto-cli as a built-in format, on the **local-only** branch `feature/emiljs-format` in `~/Github/quarto-cli` (your fork is `origin`, `quarto-dev/quarto-cli` is `upstream`). It has never been pushed and has no PR, and it stays that way until the maintainer says otherwise: **do not push that branch, open a PR, post a quarto-web PR, or comment on a quarto-cli issue or discussion without asking first.** Commit there locally, with no AI trailers. The plan is `~/Desktop/plans/2026-10-09-emiljs-quarto-format.md` (status per phase, deviations, and the Phase 5 split of work between the two repos).

- **How it fits together:** Quarto runs the engines and its Pandoc and Lua pipeline, Lua filters reshape the document into emil.js's Markdown dialect, Pandoc's `commonmark_x` writes `<stem>-emiljs.md`, and a vendored single-file build of emil.js (`src/resources/formats/emiljs/emiljs-build.mjs` in quarto-cli) turns it into `<stem>.html` in-process on Quarto's Deno. emil.js stays the only code that produces the HTML contract.
- **Identical output through both tools is a hard rule.** A construct must give the same HTML from plain emil.js (`emiljs build`, the editor) and from `format: emiljs` in Quarto, so there is one engine and it lives in emil.js. Do not convert a construct Quarto-side (Pandoc's MathML, skylighting) when emil.js can render it from the Markdown: have the Quarto filters hand the source through (`$...$` stays TeX, a fence stays a fence) and let the vendored emil.js build render it. Shiki highlighting is the model, and math follows it (KaTeX, via a `renderMath` hook). Before calling a construct done, render the same deck through both and compare the output; a difference is a bug on whichever side diverges. Quarto-side conversion is acceptable only as a stopgap, and must be recorded as one in the plan and replaced.
- **When emil.js changes what the Quarto side needs** (a new construct, a contract assertion), land it here first (PR, merge), then rebuild and re-vendor: `pnpm -r build && pnpm --filter @emiljs/cli embed:release`, copy `emiljs-build.mjs`, `LICENSE` and `LICENSE-3RD-PARTY.txt` from `packages/cli/dist/embed-release/` into that folder, and update the commit and SHA-256 in its `README.md` (and `EMILJS` in quarto-cli's `configuration` if the version changes). Vendor from a build of this repo's `main`, never from an unmerged branch.
- **Do not push a `v*` tag** to this repo for now: `embed-release.yml` publishes a public GitHub release on any `v*` tag.
- **Testing on the quarto-cli side** uses its dev binary `package/dist/bin/quarto` (never an installed Quarto), and `tests/` is the working directory for its test runner: `QUARTO_TESTS_NO_CONFIG="true" ./run-tests.sh --agent docs/smoke-all/emiljs/<file>.qmd`. Use `QUARTO_EMILJS_BUILD=<path to emiljs-build.mjs>` to render with a local emil.js build without re-vendoring.
- **Follow-ups** are tracked as issues labelled `quarto` and `follow-up` (epic: #48).

## Workflow & conventions

- Branch off `main`, implement one phase, keep checks green, verify a clean `pnpm install --frozen-lockfile`, push, open a PR. The maintainer merges between phases.
- **Commit messages** use conventional-commit prefixes matching the existing history (e.g. `feat(react): ...`, `docs: ...`).
- Design rationale lives in `DESIGN-emil-js.md`; the normative contract in `packages/contract/SPEC.md`; build status in `implementation/STATUS.md`; the roadmap in `implementation/ROADMAP.md`.
- **When opening a GitHub issue with `gh issue create`, always label it** (e.g. `gh issue edit <n> --add-label "bug,area:editor"`): at least a type label (`bug`, `enhancement`, `documentation`, `question`) and the relevant `area:*` label(s) from `gh label list`. Before filing, search for an existing issue first (`gh issue list --search "..."`); if a near-duplicate exists, don't file a new one.
- **Landing a feature or closing an issue means updating docs in the same PR, not a follow-up.** Check, and update where relevant: `implementation/STATUS.md` (add a `**<Title> (done, closes #N):**` entry in its established style, summarizing what changed and any non-obvious design call); the relevant package's `README.md` if it documents user-facing behavior (e.g. `packages/editor-app/README.md`'s "Run it" usage blurb for editor UX); `examples/showcase-deck/deck.md` per the rule below for new author-facing Markdown/frontmatter constructs; `docs/editor/` (and its screenshots) for a new editor action, gesture, shortcut or control; `packages/contract/SPEC.md` for a new contract letter; `implementation/ROADMAP.md` if it tracked the work as pending. Not every change touches every doc — judge which apply — but don't skip the ones that do just because the code change is the "real" work.
