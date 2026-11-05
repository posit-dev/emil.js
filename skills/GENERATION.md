# Skill pack generation notes

How the `emiljs` agent skill pack relates to the source of truth, and how to keep it in sync. Modeled on Slidev's `skills/GENERATION.md`.

## Source

**Written against commit:** `1d4c8e1` (main, 2026-10-31), plus `editor-roundtrip` against `8dc10ce` (2026-11-02)

| Source | Feeds |
|--------|-------|
| `packages/contract/SPEC.md` | `core-syntax`, `core-steps`, `layout-positioning`, `a11y-authoring`, `i18n-authoring` |
| `packages/runtime/src/steps/types.ts`, `docs/reference/step-behaviors.qmd` | `steps-behaviors` |
| `packages/contract/schemas/document.schema.json`, `slide.schema.json` | `core-frontmatter` |
| `packages/themes/src/tokens.ts` | `theme-vocabulary` (generated), `style-tokens`, `layout-variants` |
| `packages/themes/src/vocabulary.css` | `layout-variants`, `layout-columns-rows` |
| `packages/cli/README.md` | `core-cli`, `code-highlighting`, `style-tokens` (fonts) |
| `packages/editor/src/blocks.ts`, `packages/editor-app/README.md`, `docs/editor/files.qmd`, `docs/editor/slides.qmd` (template mode) | `editor-roundtrip` |
| `examples/showcase-deck/deck.md` | worked examples across all references |

## Structure

```
skills/
├── GENERATION.md        # this file
└── emiljs/
    ├── README.md        # install instructions
    ├── SKILL.md         # index: when to use, quick start, rules, feature tables
    └── references/      # one agent-oriented file per topic
```

## File naming

References are prefixed by category:

- `core-*`: syntax, steps, frontmatter, CLI
- `steps-*`: script on steps (the runtime behavior API)
- `layout-*`: variants, classes, columns and rows, positioning
- `style-*`: tokens, themes, fonts
- `code-*`: code highlighting
- `editor-*`: how the editor edits the same deck
- `a11y-*`: accessibility authoring
- `i18n-*`: language, direction, translation
- `theme-vocabulary.md`: generated, never edited by hand

## What is generated and what is checked

`theme-vocabulary.md` is generated from `packages/themes/src/tokens.ts`. To regenerate:

```sh
UPDATE_SKILL_PACK=1 pnpm --filter @emiljs/themes exec vitest run test/skill-pack.test.ts
```

`packages/themes/test/skill-pack.test.ts` runs in `pnpm -r test` and fails when:

- `theme-vocabulary.md` differs from what the registry produces
- `core-frontmatter.md` does not mention a key present in the document or slide schema
- `SKILL.md` loses its `name` and `description` frontmatter
- a relative link between pack files is broken

## Updating (for contributors and agents)

When an author-facing construct lands (a new `SPEC.md` assertion, a frontmatter key, a class, variant or token), update the pack in the same PR, next to `examples/showcase-deck/deck.md`:

1. Run the command above if `tokens.ts` changed.
2. Add the key to `core-frontmatter.md` (the test enforces this for schema keys).
3. Add or update the relevant reference, rewritten for agents: short, code-first, with the mistake to avoid. Do not paste the spec.
4. Add a row to the right table in `SKILL.md`.
5. Move anything now implemented out of "Not supported yet" in `core-syntax.md`.
6. Update the commit above.

To see what changed since the last sync:

```sh
git diff 1d4c8e1..HEAD -- packages/contract packages/themes/src packages/cli/README.md
```

## The `emiljs-from-quarto` pack

A second, separate skill (`skills/emiljs-from-quarto/`, issue #500) for converting a Quarto revealjs `.qmd` into an emil.js deck. It has a different trigger from authoring, so it is its own folder, and it links into `skills/emiljs/references/` for target syntax instead of repeating it.

**Written against commit:** `01d64a2` (main, 2026-10-30). Quarto behavior was verified by rendering probe decks with the quarto-cli dev binary (`package/dist/bin/quarto`), not read from docs alone.

```
skills/emiljs-from-quarto/
├── README.md, SKILL.md
├── references/   # convert-workflow, convert-structure, convert-content, convert-unsupported
└── examples/     # basics/ and workshop/, each a before.qmd and the after.md it converts to
```

The references are hand written. What is checked, by `packages/cli/test/skill-from-quarto.test.ts` (in `pnpm -r test`; the build half runs once `dist` exists, in the `gates` job):

- `SKILL.md` has `name` and `description`, and every relative link resolves
- every UPPER_SNAKE todo kind used in the pack or an example is a row in the todo table of `convert-unsupported.md`
- each `after.md` parses to the promised slide count, has no Quarto-only syntax left outside code and comments, has well-formed `TODO(convert)` markers, and builds with zero warnings

Update it when:

- an emil.js construct lands that a mapping row handled by approximation or a todo (footnotes, `.incremental`, line highlighting, auto-animate, a `. . .` syntax, a position attribute on a bare image, ...): move the row, update the references and the examples, and keep the test passing
- Quarto changes a default (the 1050 x 700 canvas) or a slide rule: re-probe with the dev binary
- a rule is moved into code (an `@emiljs/convert` Quarto adapter): keep the todo kinds as its diagnostic codes

A construct's mapping that needs a new example goes in the smallest example that shows it. Keep both examples small: they are the one place the skill shows exact output.

## Style

- Practical and concise; no design rationale (that lives in `DESIGN-emil-js.md` and `SPEC.md`)
- Show a good example and name the common mistake
- State only what is implemented. Unimplemented constructs go under "Not supported yet" so an agent does not invent syntax
- No em dashes, no hard-wrapped paragraphs

## Version history

| Date | Commit | Changes |
|------|--------|---------|
| 2026-10-15 | ad0b4c0 | Initial pack (issue #435) |
| 2026-10-30 | 01d64a2 | Added the `emiljs-from-quarto` pack (issue #500) |
| 2026-10-31 | 2bdf591 | Steps: renamed from fragments, added `core-steps` (state hooks, `count`, `for`, `reveal`) |
| 2026-10-31 | 1d4c8e1 | Steps: behavior API (`steps-behaviors`), per-step print pages, step effects (`fade`, `highlight-current`) and video clips; `emiljs-from-quarto` maps `fade-in` and `highlight-current-*` |
| 2026-11-02 | 8dc10ce | Added `editor-roundtrip` (the editor user guide, issue #533): what the editor writes into a deck and what to keep when editing it too |
