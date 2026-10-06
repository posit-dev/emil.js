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

## Gotchas (see `implementation/CONVENTIONS.md` for the full list)

- **Tests run before build**, so each package aliases its `@emiljs/*` deps to source in `vitest.config.ts` and `tsconfig.json` `paths` (subpath aliases before the bare specifier). Tests that need built `dist` guard with `describe.skipIf(...)` and run in the post-build `gates` CI job.
- **`@emiljs/runtime`** must contain no `@emiljs/core` runtime code (core is `import type` only), enforced by eslint + a post-build bundle-content test.
- **Do not rely on the `emiljs` bin inside a workspace build script** (not on `PATH` under `pnpm -r build` in CI) — call `@emiljs/cli`'s `build()` API directly.
- **Do not hand-edit generated output**: `packages/contract/fixtures/**` (regenerate via its generator) is prettier-ignored; theme schema JSON is generated too.
- The theme token bridge is a load-bearing 1:1 rule (`$emiljs-<stem>` ↔ `style:` key `<stem>` ↔ `--emiljs-<stem>`); a divergence lint enforces it. `src/tokens.ts` in `@emiljs/themes` is the source of truth.
- **`examples/showcase-deck/deck.md`** is the canonical "show everything" tech-demo/debugging deck (issue #250) and doubles as `@emiljs/editor-app`'s default `tauri dev` deck (imported via a Vite `?raw` import in `src/App.tsx`, not duplicated). Whenever a new author-facing Markdown/frontmatter construct lands (a new `SPEC.md` letter, token, class, or variant), add a slide demonstrating it here, or add it to the "Deliberately not demonstrated here" list if it's still unimplemented.
- **If the user is running `@emiljs/editor-app` in dev mode** and asks something like "what slide am I on", "look at the current slide", or "screenshot the editor" — before saying you have no visual access, check `curl http://127.0.0.1:4319/state` first. If it responds, the dev introspection server (issue #253, `packages/editor-app/README.md`'s "Dev-mode introspection" section) is live: `/state` gives navigation/document state (including `currentSlideMarkdown`, the current slide's own text), `/screenshot/slide`/`/screenshot/window` give PNGs, and `POST /slide` (prototype) lets you co-write a slide directly — `curl http://127.0.0.1:4319/slide -X POST -d '{"markdown": "..."}'` replaces the current (or a given `index`'d) slide's Markdown in the live editor, same undo/redo stack as a manual edit, but does not save to disk itself. It only exists when the app was launched with `EMILJS_EDITOR_INTROSPECT=1 pnpm --filter @emiljs/editor-app tauri dev`; a non-responsive curl just means that env var wasn't set for this session, not that the feature is broken.

## Docs site (`docs/`)

Built with **Quarto** (a separate install, not a pnpm dependency). Build the workspace first, since the pre-render step runs the CLI over the reference decks. `quarto preview docs/` to develop; see `docs/README.md`. Output (`_site/`, `.quarto/`) and generated decks (`examples/decks/`) are git-ignored. Publishes to GitHub Pages via `.github/workflows/docs.yml`.

## Workflow & conventions

- Branch off `main`, implement one phase, keep checks green, verify a clean `pnpm install --frozen-lockfile`, push, open a PR. The maintainer merges between phases.
- **Commit messages** use conventional-commit prefixes matching the existing history (e.g. `feat(react): ...`, `docs: ...`).
- Design rationale lives in `DESIGN-emil-js.md`; the normative contract in `packages/contract/SPEC.md`; build status in `implementation/STATUS.md`; the roadmap in `implementation/ROADMAP.md`.
- **When opening a GitHub issue with `gh issue create`, always label it** (e.g. `gh issue edit <n> --add-label "bug,area:editor"`): at least a type label (`bug`, `enhancement`, `documentation`, `question`) and the relevant `area:*` label(s) from `gh label list`. Before filing, search for an existing issue first (`gh issue list --search "..."`); if a near-duplicate exists, don't file a new one.
- **Landing a feature or closing an issue means updating docs in the same PR, not a follow-up.** Check, and update where relevant: `implementation/STATUS.md` (add a `**<Title> (done, closes #N):**` entry in its established style, summarizing what changed and any non-obvious design call); the relevant package's `README.md` if it documents user-facing behavior (e.g. `packages/editor-app/README.md`'s "Run it" usage blurb for editor UX); `examples/showcase-deck/deck.md` per the rule below for new author-facing Markdown/frontmatter constructs; `packages/contract/SPEC.md` for a new contract letter; `implementation/ROADMAP.md` if it tracked the work as pending. Not every change touches every doc — judge which apply — but don't skip the ones that do just because the code change is the "real" work.
