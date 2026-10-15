# Skill pack generation notes

How the `emiljs` agent skill pack relates to the source of truth, and how to keep it in sync. Modeled on Slidev's `skills/GENERATION.md`.

## Source

**Written against commit:** `ad0b4c0` (main, 2026-10-15)

| Source | Feeds |
|--------|-------|
| `packages/contract/SPEC.md` | `core-syntax`, `layout-positioning`, `a11y-authoring`, `i18n-authoring` |
| `packages/contract/schemas/document.schema.json`, `slide.schema.json` | `core-frontmatter` |
| `packages/themes/src/tokens.ts` | `theme-vocabulary` (generated), `style-tokens`, `layout-variants` |
| `packages/themes/src/vocabulary.css` | `layout-variants`, `layout-columns-rows` |
| `packages/cli/README.md` | `core-cli`, `code-highlighting`, `style-tokens` (fonts) |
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

- `core-*`: syntax, frontmatter, CLI
- `layout-*`: variants, classes, columns and rows, positioning
- `style-*`: tokens, themes, fonts
- `code-*`: code highlighting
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
git diff ad0b4c0..HEAD -- packages/contract packages/themes/src packages/cli/README.md
```

## Style

- Practical and concise; no design rationale (that lives in `DESIGN-emil-js.md` and `SPEC.md`)
- Show a good example and name the common mistake
- State only what is implemented. Unimplemented constructs go under "Not supported yet" so an agent does not invent syntax
- No em dashes, no hard-wrapped paragraphs

## Version history

| Date | Commit | Changes |
|------|--------|---------|
| 2026-10-15 | ad0b4c0 | Initial pack (issue #435) |
