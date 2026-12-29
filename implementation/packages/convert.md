# `@emiljs/convert`

Migration converters that read a competitor deck and emit `emil.js` source: reveal.js / Slidev / Marp → `emil.js`. This is **import/migration, not compatibility** (DESIGN 7): the distinction is load-bearing. A shared runtime/markup contract would force `emil.js` to inherit a competitor's DOM, keyboard model, and conventions, foreclosing the wedge (DESIGN 1, 5.7). A converter runs once, translates source, and produces idiomatic `emil.js` that then lives entirely in our own contract, so nothing about it constrains the core design.

**Design basis:** DESIGN 7 (converters, best-effort, competitor → emil.js only), 5.1 (a converter is another front-end onto the source/HTML contract), 5.7 (untrusted-input trust boundary applies).

**Depends on:** `@emiljs/contract` (target), `@emiljs/core` (emitter/serializer only). **Depended on by:** nothing. Notably does **not** depend on any renderer (DESIGN 7).

## 1. Responsibilities

For each source dialect, a parser for that dialect plus an emitter to `emil.js` Markdown (the same shape as the CLI/browser/Quarto front-ends, DESIGN 5.1):
- **reveal.js:** HTML `<section>` structure, `data-*` config, fragments, notes.
- **Slidev:** Markdown + frontmatter, `v-click`/layouts/notes (last-comment rule).
- **Marp:** Markdown + directives, `*`/`)` fragments, all-comments-as-notes.

Output is clean `emil.js` source a human can then edit, **not** a pixel-perfect one-shot reproduction (DESIGN 7).

**Keynote (`.key`) source:** the first converter that exists in code (`src/keynote/`). It is a static reader of the `.key` package, not a competitor-deck parser in the sense above, and it is best-effort in the same way: supported objects convert, unsupported ones are to be listed in a `report.md` and omitted, not flattened to images. See the package README for what converts today.

**Quarto revealjs (`.qmd`) source:** not one of the three above (reveal.js here means its HTML). It started as an agent skill rather than a converter, `skills/emiljs-from-quarto` (#500). Its `references/` are the written mapping (slide breaks from headings, heading attributes to slide YAML, `. . .` and `.incremental` to steps, `.absolute` pixels to percent, a static policy for executed chunks, and the todo kinds). A `quarto` adapter in this package would implement that mapping and reuse its todo kinds as diagnostic codes; evidence from agent runs should decide which rules move into code first.

## 2. Architecture

```
competitor source
  → dialect parser (per source)         # reuse each project's own model where practical
  → normalize to emil.js Deck structure # @emiljs/core structure
  → serialize to emil.js Markdown       # @emiljs/core.serialize
```

Coverage is best-effort (DESIGN 7):
- **Maps well:** slide splitting, headings, incremental reveals, speaker notes, per-slide config.
- **Maps partially / emits a flagged TODO** (never silently dropped): Slidev Vue components, reveal plugins, Marp custom directives.

The trust boundary (DESIGN 5.7) applies: converting untrusted competitor decks goes through the sanitizing emit path (`@emiljs/core` `sanitize: true`), since the input's provenance is not first-party.

## 3. Milestones (Stage 6)

### M6.a — Shared conversion pipeline
- [ ] The normalize→serialize backbone + the TODO-flagging mechanism.
- **Acceptance:** an unmapped feature produces a visible, greppable TODO in the output, not a silent drop.

### M6.b — Marp converter (simplest source first)
- [ ] Marp Markdown + directives + `*`/`)` fragments + comment-notes.
- **Acceptance:** a representative Marp deck converts to human-editable, conformant `emil.js` source.

### M6.c — Slidev converter
- [ ] Frontmatter, `v-click` family → explicit steps, layouts, last-comment notes.
- **Acceptance:** a representative Slidev deck converts; Vue components become flagged TODOs.

### M6.d — reveal.js converter
- [ ] `<section>` structure (flatten 2D nesting to 1D, DESIGN 5.4), fragments, `data-*`, notes.
- **Acceptance:** a representative reveal deck converts; 2D vertical stacks flatten to a documented 1D order; plugins become flagged TODOs.

## 4. Testing

- Per-source golden conversions (input deck → expected `emil.js` source).
- Round-trip sanity: converted output parses under `@emiljs/core` and passes contract conformance.
- Coverage report: which features mapped vs. TODO'd per source deck.

## 5. Open questions

- reveal 2D → 1D flattening order (DESIGN 5.4): horizontal-major with verticals inlined is the likely default; confirm in M6.d.
- Whether converters are also an AI skill (DESIGN 5.11 lists conversion as a skill): this package is the deterministic path; `@emiljs/ai` can wrap it. Keep the logic here.
