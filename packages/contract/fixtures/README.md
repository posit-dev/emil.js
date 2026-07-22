# Conformance fixtures

Each fixture is a directory that is the shared oracle for every renderer (`@emiljs/core`, later `@emiljs/react`). A renderer is conformant when, for each fixture, its output normalizes equal to the expected DOM for all three modes and the structural a11y assertions hold (DESIGN 5.5, contract.md section 4).

## Directory format

```
NN-name/
  input.md              source deck
  expected.scroll.html  expected DOM, scroll mode (static default)
  expected.deck.html    expected DOM, deck mode
  expected.print.html   expected DOM, print mode
  schema-results.json   expected frontmatter validation outcomes
  a11y.json             expected accessibility outcomes
```

The three `expected.*.html` files are compared after passing through the DOM normalizer (`@emiljs/contract/normalizer`), so attribute order and formatting are irrelevant; only structure is pinned. In Stage 0 the three mode files differ only by the container's `data-mode` (per SPEC A10 the DOM is one tree across modes); deck-mode windowing markers are added in Stage 1.

## Consuming fixtures

Node consumers use `@emiljs/contract/fixtures`:

```ts
import { listFixtures, loadFixture } from '@emiljs/contract/fixtures';
```

and drive them against a renderer with `runConformance` from `@emiljs/contract/conformance`.

## Regenerating

The `expected.*.html` and JSON files are generated from canonical definitions in `scripts/gen-fixtures.mjs` so the three mode files stay consistent. To add or change a fixture, edit that script and run:

```
node scripts/gen-fixtures.mjs fixtures
```
