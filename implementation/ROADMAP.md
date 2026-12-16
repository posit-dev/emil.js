# emil.js: Implementation Roadmap

The execution plan for building `emil.js` as a single **monorepo** (pnpm workspace) delivered in stages. This is the index and the sequencing document; each workspace package has its own spec under `implementation/packages/`. It is grounded in `DESIGN-emil-js.md` (the what and why) and `RESEARCH-existing-slide-libraries.md` (the competitive basis). Every component below cites the design section it implements.

This document decides three things: which packages exist, how they depend on each other, and in what order they get built. It does not restate the design rationale; it turns the design into buildable work.

The monorepo is a packaging decision, not an architectural one. The component boundaries from the design are unchanged; they are workspace packages instead of separate repositories. Any package can be extracted to its own repo later without a design change, because the boundaries (contract, dependency direction, bundle isolation) are the same either way. We start mono because the two things this project works hardest to protect are cheaper to enforce in one tree: the **shared conformance fixtures** stop being a cross-repo publish-and-pin dance, and a **contract-breaking change lands as one atomic changeset** across every dependent instead of a fan-out of coordinated PRs.

---

## 1. Guiding constraints (carried from the design)

These are not up for re-litigation at implementation time. They are the invariants the whole build protects.

- **The HTML contract is the product.** Standalone, Quarto, and framework front-ends are peers onto one contract, not layers stacked on each other (DESIGN 5.1). The contract is its own package (`@emiljs/contract`) and is versioned independently of any renderer, even inside the monorepo.
- **Static-first, JS as progressive enhancement.** The static artifact is the accessible baseline (content renders and prints statically; interactive navigation is a JS enhancement); nothing load-bearing lives in JS (DESIGN 5.2). This dictates the build order: the static path ships and is conformance-tested before any runtime exists.
- **The slide is a hard bounding box.** One coordinate system (the fixed-aspect canvas), no reflow, overflow clips (DESIGN 5.2, section 3). This is a pure-CSS property of the baseline and is locked in Stage 0.
- **Accessibility + i18n is the wedge.** It is designed in, not retrofitted (DESIGN 1, section 3). Every stage carries a11y/i18n acceptance criteria; there is no "a11y pass" stage because there is no stage without it.
- **Minimal emitted DOM.** A thin, semantic DOM with no wrapper soup (DESIGN 5.4, section 3). The emitter in `@emiljs/core` owns this and the contract package enforces it via conformance fixtures.
- **Framework-agnostic core.** React is a renderer, never the core runtime (DESIGN 5.5).

## 2. Workspace package set

Nine npm packages plus one non-npm Quarto extension. Names are proposals; each links to its full spec. The `Stage` column is the earliest stage the package is worked in. npm packages are published under the `@emiljs/*` scope from `packages/`; the Quarto extension lives in `extensions/` and ships to the Quarto registry, not npm.

| Package | Path | Responsibility | Design § | Stage | Spec |
|---|---|---|---|---|---|
| `@emiljs/contract` | `packages/contract` | The HTML/markup contract spec, JSON Schemas, shared conformance fixtures. No runtime. | 5.1, 5.4 | 0 | [packages/contract.md](packages/contract.md) |
| `@emiljs/core` | `packages/core` | Environment-agnostic preparser + Markdown parser + emitter (md → contract HTML), plus the baseline static CSS (canvas, three modes, bounding box). | 5.1, 5.2, 5.3, 5.4 | 0 | [packages/core.md](packages/core.md) |
| `@emiljs/runtime` | `packages/runtime` | Deck-mode JS enhancement: windowing, index nav, `KeyboardEvent.key`, steps, transitions, timed/autoplay, presenter view. Vanilla. | 5.2, 5.4, 5.10 | 1 | [packages/runtime.md](packages/runtime.md) |
| `@emiljs/cli` | `packages/cli` | Node CLI: build, dev server + HMR, self-contained bundling, exports (PDF/PNG/PPTX, social cards). | 5.1, 5.2 | 1 | [packages/cli.md](packages/cli.md) |
| `@emiljs/themes` | `packages/themes` | Bundled themes, class/variant vocabulary, location + edge-clipping helpers, SCSS↔YAML token cascade, JSON Schema generation. | 5.6, 5.3 | 2 | [packages/themes.md](packages/themes.md) |
| `@emiljs/react` | `packages/react` | Official React renderer against the contract; owns the DOM, reconciles live edits. | 5.5 | 4 | [packages/react.md](packages/react.md) |
| `quarto-emiljs` | `extensions/quarto-emiljs` | Quarto output format extension: `_extension.yml`, template, Lua filters, prebuilt bundled runtime. Not npm-published. | 5.7 (§6), 5.5 | 5 | [packages/quarto-emiljs.md](packages/quarto-emiljs.md) |
| `@emiljs/convert` | `packages/convert` | Converters: reveal.js / Slidev / Marp → `emil.js` source. | 7 | 6 | [packages/convert.md](packages/convert.md) |
| `@emiljs/editor` | `packages/editor` | Direct-manipulation WYSIWYG layer above the core (fits the React renderer). | 5.8 | 7 | [packages/editor.md](packages/editor.md) |
| `@emiljs/ai` | `packages/ai` | AI authoring skills over the parser + contract. | 5.11 | 8 | [packages/ai.md](packages/ai.md) |

The core/extension boundary (DESIGN 5.9) is an open question that these packages deliberately encode as a *default answer to be revised*: steps/transitions/timed live in `@emiljs/runtime` for now, presenter is a runtime sub-module with its own entry point so it can be split into a separate package later without a contract change. In the monorepo this split is nearly free (a new directory under `packages/` and an `exports` entry), which is the point of starting mono. See each spec's "Core-surface stance" note.

**Correction (Quarto-parity content-type work, `implementation/CONTENT-TYPES.md`):** math/highlighting turned out not to fit the "runtime sub-module" framing above — parsing and rendering happen at build time in `@emiljs/core` (markdown-it runs there, not in the browser), so the pluggable slot is a `@emiljs/core` hook (`setMarkdownHooks`), not a `@emiljs/runtime` sub-module. Code highlighting and math are implemented this way (`highlightCode` and `renderMath`, SPEC A20, A36).

## 3. Dependency graph

Direction is enforced by `workspace:*` dependencies plus per-package build config; the tree does not change the arrows, only how they are wired.

```
@emiljs/contract  (spec + schemas + fixtures; depended on by everyone, depends on nothing)
      │
      ├── @emiljs/core ──────────────┬── @emiljs/cli
      │        │                     │
      │        ├── @emiljs/runtime ──┘
      │        │        │
      │        │        └── @emiljs/react ── @emiljs/editor
      │        │
      │        └── @emiljs/themes  (consumed by core build, cli, react, quarto)
      │
      ├── quarto-emiljs   (consumes core contract output + prebuilt runtime + themes)
      ├── @emiljs/convert (depends on contract + core emitter only)
      └── @emiljs/ai      (depends on core parser + contract; sits above everything)
```

Rules the graph enforces:
- Nothing depends on `@emiljs/cli` (it is a leaf front-end); front-ends (cli, react, quarto) are siblings onto the contract, per DESIGN 5.1.
- `@emiljs/convert` depends only on the contract and the emitter, never on a renderer: a converter is import, not compatibility (DESIGN 7).
- `@emiljs/runtime` never imports `@emiljs/core` at runtime in the shipped artifact; it enhances a DOM the core already emitted. The build-time dependency is for shared types and the contract only. In the monorepo this is enforced as a bundler `external` on `@emiljs/core` plus a lint rule forbidding non-`import type` from core, not just by repo separation.
- `quarto-emiljs` is not a source consumer of `@emiljs/runtime`; a workspace build step copies `@emiljs/runtime`'s **prebuilt dist bundle** into the extension. The extension is excluded from the npm-publish set.

## 4. Stage sequencing

Each stage ends in a shippable, testable artifact. A stage is not "done" until its acceptance gate passes. Stages activate packages in the same tree; earlier packages keep their gates green as later ones land (CI runs the whole workspace).

### Stage 0 — Contract + static-first core
Packages: `@emiljs/contract`, `@emiljs/core`.
Deliverable: `md → static HTML` that renders content and prints **statically** (scroll navigation is CSS scroll-snap; stepping between slides is the runtime JS enhancement), honoring the bounding box and three render modes via CSS only.
Gate: a reference deck passes contract conformance; PDF print output is one-slide-per-page and pixel-stable across viewport sizes; axe-core clean on the static artifact; `prefers-reduced-motion`/`prefers-color-scheme` respected in CSS.

### Stage 1 — Deck runtime + CLI
Packages: `@emiljs/runtime`, `@emiljs/cli`.
Deliverable: JS deck mode (windowed, keyboard, steps, transitions) as pure enhancement over the Stage 0 artifact; a CLI that builds and serves with HMR.
Gate: disabling JS still yields the Stage 0 artifact unchanged (enhancement is non-load-bearing); keyboard nav works on a non-US layout; `prefers-reduced-motion` disables transitions; the runtime bundle carries no `@emiljs/core` runtime code (verified against the bundle, per §3).

### Stage 2 — Token cascade + class vocabulary
Package: `@emiljs/themes`.
Deliverable: the hierarchical token cascade (DESIGN 5.6) exposed as the per-slide/document `style:` key, the bundled class vocabulary (location + edge-clipping + image-fit helpers), the SCSS↔YAML↔CSS-var 1:1 bridge, a generated JSON Schema for frontmatter autocomplete, and bundled themes (light + a separate dark theme). `variant` styling was deferred to Stage 2b (below); `layout` was folded into `variant` there.
Gate: the same SCSS var name and YAML key resolve to one CSS custom property (1:1 vocabulary); a per-slide `class`/`style` override lands via the cascade with no raw CSS; schema-driven autocomplete validates a sample deck.

### Stage 2b — Variant mechanism (done)
Packages: `@emiljs/contract`, `@emiljs/core`, `@emiljs/themes` (extends Stage 2).
Deliverable: `variant` as a first-class, list-valued per-slide styling axis, with `layout` folded into it (the `layout` key, `data-layout`, and `$defs/layouts` removed). `variant` is authored as a string or list (mirroring `class`), normalized + merged through the `defaults` cascade, and emitted as a single space-separated `data-variant`. The library bundles **no** variant vocabulary: `data-variant` is a theme-defined styling hook (`[data-variant~="…"]`); the schema generator constrains `variant` only when a theme declares its names. Built on the Stage 2 cascade/bridge/schema with no rework of Stage 2 output.
Gate (met): a per-slide `variant` yields an author theme's treatment with no raw CSS (reference-deck `focus` variant e2e), a per-slide `style:` override still beats a variant, and the schema validates/rejects variant names per the active theme. Parked follow-ons (not blocking) in [#28](https://github.com/EmilHvitfeldt/emil.js/issues/28): a possible bundled baseline vocabulary and spatial-arrangement variants.

### Stage 3 — Export fidelity + self-contained (done)
Package: `@emiljs/cli` (extends Stage 1; adds the `ogImage` document key to `@emiljs/contract`).
Deliverable: `--self-contained` single-file output; PDF/PNG export; PPTX as EMU coordinate mapping off the bounding box; `ogImage:auto` social cards. Exports run through one `BrowserDriver` seam: bring-your-own-browser (`puppeteer-core`, no bundled Chromium) in the shipped CLI, Playwright dev/CI-only.
Gate (met): self-contained file renders identically from `file://` with no network; PPTX opens as editable shapes in PowerPoint (block-level text + picture shapes, exact 9525 EMU/px mapping), not images. PPTX shipped at the editability floor; fidelity beyond block level is parked (not blocking) in [#40](https://github.com/EmilHvitfeldt/emil.js/issues/40).

### Stage 4 — React renderer
Package: `@emiljs/react`.
Deliverable: an official React renderer producing the identical contract DOM, with reconciliation on live edits.
Gate: rendered DOM is byte-comparable (modulo framework-inert attributes) to the vanilla emitter for a shared fixture set; a11y parity with vanilla.

### Stage 5 — Quarto format (paused)
Package: `quarto-emiljs` (`extensions/`).
Deliverable: `format: emiljs` mapping Pandoc's heading/`---` structure onto the contract via template + Lua, bundling the prebuilt runtime.
Gate: a `.qmd` renders to a conformant deck; the a11y gaps the Quarto `revealjs` format inherits are demonstrably absent here; the bundled runtime matches the `@emiljs/runtime` version recorded in the extension manifest.
Status: started (the Quarto → emil.js shim, #73); paused mid-stream to pull Stage 7 forward (see note below). No dependency forces this order — resume when convenient.
Update: the design changed from an extension (Lua plus a Pandoc template) to a built-in `format: emiljs` in quarto-cli that writes emil.js's Markdown dialect with Pandoc and then runs a vendored build of emil.js in-process, so emil.js stays the only code that produces the HTML contract. Phase 1, the embeddable build in `@emiljs/cli` (`buildDeck`, `dist/emiljs-build.mjs`), is done; the quarto-cli work is tracked in the plan `2026-10-09-emiljs-quarto-format.md` and the `extensions/quarto-emiljs-shim` is retired once the format lands.

### Stage 6 — Converters
Package: `@emiljs/convert`.
Deliverable: best-effort reveal/Slidev/Marp → `emil.js` source, unmapped features emitted as flagged TODOs.
Gate: a representative deck from each source converts to human-editable, conformant `emil.js` source.
Note: the package exists and has a Keynote (`.key`) converter, which is not one of the three sources above (see `~/Desktop/plans/2026-12-11-keynote-converter.md`); the reveal.js, Slidev and Marp converters are not started.
Note: Quarto revealjs `.qmd` conversion started as an agent skill (`skills/emiljs-from-quarto`, #500), not as a converter. A deterministic Quarto adapter in `@emiljs/convert` is still open and would implement that skill's mapping; #53 (reveal.js HTML) is a different input.

### Stage 7 — Direct manipulation (next up, pulled forward)
Package: `@emiljs/editor`.
Deliverable: drag/resize/property edits that write back through the parser to clean `.md` diffs (never regex patching), on the React renderer.
Gate: an edit made by dragging produces a minimal, reviewable source diff and re-renders identically.
Sequencing note: per the dependency graph (§3), `@emiljs/editor` depends only on `@emiljs/react` (Stage 4, done), `@emiljs/core`, `@emiljs/themes`, and `@emiljs/contract` — not on `quarto-emiljs` or `@emiljs/convert`. The 5 → 6 → 7 order above was an authoring choice, not a dependency requirement, so Stage 7 is being started ahead of 5/6.

### Stage 8 — AI skills
Package: `@emiljs/ai`.
Deliverable: discrete skills (draft-from-outline, restyle, a11y-repair, translate, convert, tighten-overflow) over the parser + vocabulary.
Gate: each skill emits structured edits via the parser, producing clean diffs; a11y-repair and translate skills demonstrably exercise the wedge.
Also: an agent skill pack, `skills/emiljs` (done, #435), which teaches coding agents the Markdown directly and needs no package. A second pack, `skills/emiljs-from-quarto` (done, #500), teaches an agent to convert a Quarto revealjs `.qmd` by hand; it is the first conversion path and the specification a Stage 6 Quarto adapter would implement.

## 5. Monorepo layout and conventions

Shared decisions so the workspace stays coherent. Detailed per package, summarized here.

### Tree
```
emil.js/
├── pnpm-workspace.yaml          # packages/*, extensions/* (extensions excluded from publish)
├── package.json                 # private root: workspace scripts + shared devDeps only
├── tsconfig.base.json           # shared TS config; per-package tsconfig extends it
├── .changeset/                  # changesets config + pending changes
├── packages/                    # the nine @emiljs/* npm packages (one dir each)
├── extensions/
│   └── quarto-emiljs/           # Lua + template + prebuilt runtime bundle; not npm-published
└── examples/                    # reference decks consumed by CI gates
```

### Conventions
- **Language/tooling:** TypeScript, `pnpm` workspaces, Vitest, `tsup` (Rollup under the hood) for library builds. Each package owns its own `build`/`test`/`lint` scripts; the root aggregates them (`pnpm -r`), and `turbo` (or `pnpm --filter ... --recursive`) sequences by the dependency graph. The Quarto extension is Lua + template + a prebuilt runtime bundle copied in at build time.
- **Internal deps:** packages reference each other with `workspace:*`; publish rewrites these to the concrete version. This is what makes cross-package changes atomic in one commit.
- **Bundle correctness (the reason directories matter):** every published package declares an explicit `exports` map, `files` allowlist, `sideEffects` (CSS files marked side-effectful so tree-shaking never drops `base.css`), and correct `type: module` / dual-output where a consumer needs CJS. Externals are set so no package inlines another `@emiljs/*` package (they resolve at the consumer); the sole exception is `quarto-emiljs`, which deliberately vendors a prebuilt runtime bundle because Quarto has no npm resolver.
- **Versioning:** Changesets. The **contract** carries the meaningful version; renderers declare a supported contract range (semver on `@emiljs/contract`), mirroring Slidev's `engines.slidev` semver check. A contract-breaking change is a major bump; because dependents live in the same tree, the bump and every dependent's adaptation land in **one changeset / one PR**, replacing the polyrepo coordinated-PR fan-out.
- **Conformance:** `@emiljs/contract` ships a fixture suite (source + expected DOM + expected schema results) that `@emiljs/core` and `@emiljs/react` both run in CI via `workspace:*` — no publish step between authoring a fixture and both renderers consuming it. This is what keeps the two renderers behavior-compatible (the accepted cost in DESIGN 5.5).
- **A11y/i18n gates in CI:** axe-core on the static artifact, a keyboard-nav test on a non-US layout, and a reduced-motion assertion are required checks for every package that emits or drives DOM. CI runs the whole workspace on each PR (with graph-aware caching), so a change in `core` re-runs `react`'s parity gate automatically.
- **Trust boundary:** raw injection allowed for first-party authoring; the security allowlist engages in the converter/untrusted path (DESIGN 5.7). `@emiljs/core` exposes both a trusted and a sanitizing emit mode.

## 6. Open questions tracked at the program level

These cut across packages and are resolved as stages land, not up front.

- **Core-surface line (DESIGN 5.9):** which runtime sub-modules become their own packages (or extension packages). Revisited at the end of Stage 1 and Stage 2 with real bundle-size data; cheap to act on in the monorepo.
- **`layout` as a per-slide key (DESIGN 5.3/5.6):** whether spatial arrangement is a distinct key or folds into class/variant. **Resolved (Stage 2b): the `layout` key is removed and folded into `variant`.** There is one list-valued per-slide styling axis, `variant`; a spatial-arrangement variant is just another theme-defined `data-variant` name. Spatial-arrangement variants and their content-to-region question are parked (not blocking) in [#28](https://github.com/EmilHvitfeldt/emil.js/issues/28).
- **Theme override depth (DESIGN 5.6):** token-layer-only vs. raw-cascade access. **Resolved (Stage 2, token-first):** `style:` overrides resolve only to the theme's exposed CSS custom properties (`--emiljs-*`), enforced by the schema's `tokens.propertyNames`; raw CSS stays the HTML-passthrough escape hatch (DESIGN 5.7).
- **Token vocabulary stability (DESIGN 5.6):** **Resolved (Stage 2):** a v0 name registry with stability tiers (stable / unstable / reserved) is documented in `packages/themes/README.md` and the Stage 2 plan; the 1:1 rule (`$emiljs-<stem>` ↔ `<stem>` ↔ `--emiljs-<stem>`) is enforced by the divergence-lint CI gate.
- **PPTX package boundary (DESIGN 5.9, `packages/cli.md` §6):** whether PPTX generation lives in `@emiljs/cli` or its own package given its size/complexity. **Stage 3 keeps it in-CLI**, behind an internal module boundary (`src/export/pptx.ts` + `measure.ts`) so extracting it later is a directory move, not a rewrite. Revisit against the core-surface line if the exporter grows. PPTX also shipped at the editability floor; the fidelity gap (inline runs, CSS effects, tables/SVG/code, non-16:9) is parked (not blocking) in [#40](https://github.com/EmilHvitfeldt/emil.js/issues/40).
- **Convention-based extension loading (DESIGN 5.9), resolved:** explicit. A deck lists its extensions in `extensions:`, and a bare name resolves to a built-in or to `emiljs-extensions/<name>` next to the deck. Auto-discovery was rejected on trust and legibility grounds.
- **Skill packaging (DESIGN 5.11):** bundled vs. extension, local vs. hosted. Deferred to Stage 8.
- **When (if ever) to extract a package to its own repo:** the monorepo is the default; extraction is only considered if a package's release cadence, external-contributor surface, or CI cost diverges sharply. Boundaries are already repo-extractable by design, so this stays a packaging decision, revisited if it becomes real.

---

*Per-package specs: `implementation/packages/`. Design basis: `DESIGN-emil-js.md`. Competitive basis: `RESEARCH-existing-slide-libraries.md`.*
