# `@emiljs/ai`

AI-assisted authoring as a set of discrete, composable **skills** over the parser + vocabulary, not a monolithic "AI mode" (DESIGN 5.11). The bet: an AI is just another front-end onto the same source/HTML contract (DESIGN 5.1), so the properties that make the deck good for humans make it good for a model. Skills live above the core, so the static-first artifact never depends on any of them; the core owes them only the invariants it already provides (clean contract, stable ids, enumerable vocabulary).

**Design basis:** DESIGN 5.11 (clean contract + parser + skills; three pillars), 5.1 (AI as another client of the contract), 5.6 (enumerable vocabulary), 5.3 (JSON Schema constrains output), 5.8 (parser write-back = surgical edits), 1 (a11y + i18n are the highest-value skills).

**Depends on:** `@emiljs/core` (parser/serialize), `@emiljs/contract` (schemas, stable ids), `@emiljs/themes` (vocabulary + generated schema), `@emiljs/convert` (conversion skill wraps it). **Depended on by:** nothing (sits above everything).

## 1. The three pillars (DESIGN 5.11)

1. **Clean, legible design is the substrate.** Plain Markdown, a small orthogonal vocabulary (`***`, `---`, `class`/`variant`/`layout`), styling-by-named-vocabulary, minimal DOM, and the fixed bounding box (one unambiguous meaning for "top-right"). A model's output space is constrained and checkable by the JSON Schema that already exists (DESIGN 5.3).
2. **The parser is the safe read/write interface.** Edits go through `@emiljs/core.parse`/`serialize` and the stable id scheme (DESIGN 5.8), so "change this slide's header color", "reorder these two slides", "add alt text" become structured operations landing as clean diffs, not fragile string edits. Typed surface for the model, reviewable diff for the human.
3. **A selection of usable skills, not a monolith.** Each skill is a narrow, inspectable operation over the parser + vocabulary.

## 2. Skill set (DESIGN 5.11)

Each is a discrete operation with a typed input/output over the `Deck` structure:
- **draft-from-outline:** outline → first-draft `emil.js` deck.
- **restyle / apply-theme:** apply a theme/variant across a deck via the cascade vocabulary.
- **a11y-repair:** alt text, contrast, reading order (the wedge, DESIGN 1: high-value, well-scoped).
- **translate / localize:** i18n a deck (the wedge, DESIGN 1).
- **convert:** wrap `@emiljs/convert` as a skill (the deterministic path stays in that package, DESIGN 7).
- **tighten-overflow:** fix slides overflowing the fixed canvas (DESIGN 5.2). Detecting overflow means measuring whether content exceeds the fixed `--emiljs-basis` box. Prefer a cached, arithmetic measurement pass over per-candidate DOM queries: `getBoundingClientRect`/`offsetHeight` force synchronous layout reflow, which is slow when a skill probes many size/wrap candidates. The [`chenglou/pretext`](https://github.com/chenglou/pretext) approach is the reference: measure text runs once via canvas `measureText()` (using the browser font engine as ground truth), cache the widths, then compute fit purely arithmetically. Because the canvas layout box is a constant basis (never viewport-dependent), a single measurement pass is valid at every viewport size.
- **suggest-layout (done, closes #442):** propose a layout from content. Structural cases (one blockquote, one image, a lone heading, a first-slide title, an existing `.columns`) are read off `inspectSlide`'s `blocks` with no model; the rest are asked of the model against the theme's variant names. Reports by default, writes only slide frontmatter and a `.columns` wrapper on `apply`. Gate: `packages/ai/e2e/suggest-layout.spec.ts`.

Skills are narrow and inspectable, keeping the AI story honest with the rest of the design: they emit structured edits via the parser, producing clean diffs a human reviews.

## 3. Architecture

```ts
export interface Skill<In, Out> {
  name: string;
  description: string; // what an agent reads to choose the skill
  inputSchema: object; // JSON Schema for In, validated by runSkill
  run(deck: Deck, input: In, ctx: SkillContext): Promise<SkillOutcome<Out>>;
  // SkillOutcome is { deck, output }; never raw string patches.
}
// runSkill(skill, deck, input, ctx) returns SkillResult<Out>:
// { deck, output, changes, source, lines } with the diff derived by the framework.
```

Deviation from the first sketch: a skill returns `{ deck, output }` and `runSkill` derives the diff summary (`changes`, `lines`) from the before and after decks, rather than the skill reporting its own. A skill cannot misreport what it changed, and the round-trip and vocabulary checks apply to every skill without each one remembering them.

- All skills operate on the `@emiljs/core` `Deck` structure and re-serialize through `@emiljs/core.serialize` (pillar 2). No skill regex-patches source.
- The theme-aware JSON Schema (`@emiljs/themes`) constrains and validates a skill's vocabulary choices (pillar 1), so output is checkable.
- Skills are model-agnostic clients: where the model runs (local vs. hosted) is a `SkillContext` concern, an open question (DESIGN 5.11), not baked into the skill.

## 4. Milestones (Stage 8)

### M8.0: Agent skill pack (done, #435)
- [x] `skills/emiljs/`: `SKILL.md` + `references/`, written for any coding agent, modeled on Slidev's `skills/` folder. No runtime. The vocabulary reference is generated from `@emiljs/themes` and checked by a test; see `skills/GENERATION.md`.
- This is the discovery surface for agents (the "Agent/skill API surface" open question below): the pack teaches the Markdown directly and points at the deterministic `@emiljs/ai` operations once they exist.
- [x] `skills/emiljs-from-quarto/` (done, #500): a second pack for converting a Quarto revealjs `.qmd` to emil.js by hand, with tested worked examples. It is separate from the `convert` skill below (blocked on `@emiljs/convert`, #443): it needs no package, and its mapping is what that package's Quarto adapter would implement.

### M8.a — Skill framework + schema validation (done, #61)
- [x] The `Skill` interface, parser-based read/write, schema-checked output, the `SkillContext` model seam, a registry (`listSkills`, `getSkill`), and the `reorder-slides` reference skill.
- **Acceptance:** a trivial skill (e.g. reorder slides) produces a clean, minimal diff via the parser and validates against the schema.

### M8.b — Wedge skills (a11y-repair, translate)
- [x] **a11y-repair** (done): `auditDeck` + `a11yRepair`, over core's `inspectSlide`. Alt text from the model, heading-order and reading-order repairs deterministic. Gate: `packages/ai/e2e` runs axe-core before and after (`link-name`, `heading-order`); axe cannot see a missing alt on a plain Markdown image (emil.js always emits `alt=""`). Contrast repair is not done.
- [x] **translate / localize** (done): protects code, math, link targets, attribute spans and raw HTML behind markers, checks every reply, splices it back into the exact source lines, and puts back a slide whose rendered structure changed. Sets `lang` and `dir: rtl`. Gate: `packages/ai/e2e/translate.spec.ts` (Arabic: structure preserved, computed `direction: rtl`, no new axe violations).
- **Acceptance:** a11y-repair adds alt text / fixes reading order as structured edits that improve the axe-core result; translate produces a localized deck preserving structure and RTL where applicable.

### M8.c — Authoring skills (draft, restyle, tighten-overflow)
- [x] **draft-from-outline** (done): the model fills in a structure, the skill composes the Markdown; images become placeholders.
- [x] **restyle** (done): theme, tokens, variants and classes through the vocabulary, directly or from an instruction.
- [x] **tighten-overflow** (done): shrinks the slide font size by the least that fits (floor `minScale`), else splits the slide, else reports. Layout measured in a browser through `ctx.measure` / `createPageMeasurer`; fit computed arithmetically from one measurement (canvas `measureText()` word widths), then verified. Gate: `packages/ai/e2e/tighten-overflow.spec.ts`.
- **Acceptance:** each emits vocabulary-valid, schema-checked output; tighten-overflow resolves a known overflow against the fixed canvas.

## 5. Testing

- Every skill: output re-parses, round-trips through `serialize`, and validates against the theme-aware schema.
- Diff minimality assertions (surgical, reviewable edits, DESIGN 5.11 pillar 2).
- Wedge skills carry the a11y/i18n acceptance checks as their success metric.

## 6. Open questions (DESIGN 5.11, tracked to Stage 8)

- Skill packaging: bundled vs. extension (with `@emiljs/editor` and the core-surface question, DESIGN 5.9).
- Agent/skill API surface: how an external agent discovers and invokes skills.
- Local vs. hosted model execution: a `SkillContext` policy, deferred.
