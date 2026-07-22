# @emiljs/contract

The emil.js HTML/markup **contract**: the normative DOM spec ([`SPEC.md`](./SPEC.md)), the frontmatter JSON Schemas ([`schemas/`](./schemas)), and the shared **conformance fixtures** ([`fixtures/`](./fixtures)). This package is the static content contract; it ships no runtime beyond a DOM normalizer.

Per DESIGN 5.1 the contract is the product: standalone, Quarto, and framework renderers are peers that each target it. This package is depended on by everyone and depends on nothing.

## Exports

| Entry | What |
|---|---|
| `@emiljs/contract` | Contract version, frontmatter types, and the JSON Schemas as data. |
| `@emiljs/contract/normalizer` | `normalize(html)` — deterministic HTML normalization for comparison. |
| `@emiljs/contract/fixtures` | Node-only fixture loader (`listFixtures`, `loadFixture`, `loadFixtures`). |
| `@emiljs/contract/conformance` | `runConformance(render)` — drives every fixture through a renderer. |
| `@emiljs/contract/schemas/*` | The raw `.json` schema files, for editors/tooling. |

## Versioning and the supported contract range

The contract carries the **meaningful** version for the whole project (ROADMAP 5). It is semver: a breaking change to the normative DOM (`SPEC.md`) or the schemas is a **major** bump.

Renderers declare the contract range they satisfy rather than pinning an exact version, mirroring Slidev's `engines.slidev` check. The convention:

```jsonc
// a renderer's package.json
"peerDependencies": { "@emiljs/contract": ">=0.1.0 <0.2.0" }
```

Because every renderer runs this package's fixture suite in CI (via `workspace:*`, no publish step in between), a contract change and every dependent's adaptation land in **one changeset / one PR** instead of a coordinated multi-repo fan-out. Adding a fixture here is how a behavior gets locked for all renderers at once.

`@emiljs/contract` is **not yet published to npm**; during Stage 0 the workspace consumes it via `workspace:*`. It will publish once the v0 contract stabilizes.

## Proving a renderer conformant

```ts
// in the renderer's test suite
import { runConformance } from '@emiljs/contract/conformance';
import { render } from '../src/index.js';

runConformance((source, mode) => render(source, mode));
```

This asserts, for every fixture and every render mode, that the emitted DOM normalizes equal to the expected DOM, plus the universal structural, accessibility, and negative (no-wrapper-soup / no-framework-runtime) rules from `SPEC.md`.
