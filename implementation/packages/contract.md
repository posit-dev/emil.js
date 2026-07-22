# `@emiljs/contract`

The HTML/markup contract, its JSON Schemas, and the shared conformance fixtures. This package contains **no runtime code**: it is the spec that every front-end targets and the test suite that proves they hit it. Per DESIGN 5.1, the contract is the product; standalone, Quarto, and framework renderers are peers onto it. Versioning the contract separately is what lets renderers declare a supported range and stay behavior-compatible (DESIGN 5.5).

**Design basis:** DESIGN 5.1 (one contract, multiple front-ends), 5.4 (minimal DOM), 5.2 (three render modes), 5.3 (frontmatter model), 3 (minimal-markup principle).

**Depends on:** nothing. **Depended on by:** everyone.

## 1. What this package defines

1. **The DOM contract.** The exact, minimal HTML an `emil.js` deck is, in all three render modes, as a normative spec plus a machine-checkable schema.
2. **The frontmatter schemas.** JSON Schema for the document-wide block and the per-slide block (DESIGN 5.3), including the theme-aware variant that enumerates a theme's variants/layouts/classes for editor autocomplete.
3. **Conformance fixtures.** Source deck + expected DOM + expected schema outcomes, run in CI by `@emiljs/core` and `@emiljs/react` so both renderers are provably equal.
4. **The contract version.** Semver; a breaking DOM/schema change is a major bump that fans out to renderers as coordinated PRs.

## 2. The DOM contract (normative shape)

The minimal-DOM principle (DESIGN 3, 5.4) means the emitted tree is a container, slide elements, and the author's own content, with no scaffolding divs. The canvas *is* the coordinate system and the styling target (DESIGN 5.2). Illustrative skeleton:

```html
<div class="emiljs" data-mode="scroll" lang="en" dir="ltr">
  <section class="slide" id="s1" aria-roledescription="slide" aria-label="Slide 1 of 3">
    <!-- author content, unwrapped -->
    <h1>Hello</h1>
  </section>
  <section class="slide" id="s2" data-variant="inverse" aria-roledescription="slide" aria-label="Slide 2 of 3">
    ...
  </section>
</div>
```

Normative rules (each is a conformance assertion):
- The deck is exactly one `.emiljs` container holding `section.slide` children. No intermediate wrappers (contrast reveal's `.reveal > .slides`, called out in DESIGN 3).
- Per-slide backgrounds paint on the `section.slide` element itself, never a separate full-window layer (DESIGN 5.2 bounding box). There is no background sibling element in the contract.
- Author content is emitted **unwrapped** as direct children of the slide. Fragments carry a data attribute, not a wrapper.
- `class`/`variant` resolve to plain CSS classes / a `data-variant` attribute on the slide (DESIGN 5.6); no inline style is emitted for them.
- `id` is a stable anchor per slide (and per addressable element), supporting `:target` deep linking (DESIGN 5.2) and write-back (DESIGN 5.8, 5.11). The id scheme is specified here because both the editor and AI skills depend on its stability.
- ARIA: each slide is a labeled region; the deck carries a visually-hidden live region for nav announcements. The static artifact is a11y-complete (DESIGN 5.2): ARIA is in the contract, not added by JS.
- `data-mode` is one of `scroll` | `deck` | `print`; the same DOM serves all three (DESIGN 5.2). `scroll` is the static default (CSS scroll-snap, no runtime required).
- Fragments are visible by default and only stepped in `deck` mode; nothing in the contract hides them in the static artifact; stepping/hiding is the runtime's job (DESIGN 5.2).

The contract also specifies what is **not** allowed: no framework runtime attributes baked in, no per-element scaffolding, no wrapper soup (DESIGN 3). Conformance includes negative assertions.

## 3. Frontmatter schemas

Two schemas keyed by position (DESIGN 5.3):
- `document.schema.json`: deck-level keys (`title`, `theme`, `autoplay`, `self-contained`, defaults that cascade). `theme` is document-only.
- `slide.schema.json`: `class` (list), `variant` (string), `layout` (tentative), plus token overrides drawn from the theme vocabulary.
- `theme-aware.schema.json` (generated, not authored here): `@emiljs/themes` emits this by enumerating the active theme's variants/layouts/classes/tokens (DESIGN 5.3, 5.6). This package owns the schema *shape*; `@emiljs/themes` fills it.

The 1:1 SCSS-var ↔ YAML-key rule (DESIGN 5.6) is expressed as a schema constraint: the per-slide override key set is exactly the token name set the theme exposes.

## 4. Conformance fixture format

Each fixture is a directory:

```
fixtures/basic-two-slide/
  input.md              # source deck
  expected.scroll.html  # normalized expected DOM, scroll mode
  expected.deck.html    # deck-mode DOM (windowing markers included)
  expected.print.html   # print-mode DOM
  schema-results.json   # expected validation outcomes for the frontmatter
  a11y.json             # expected axe-core pass + required ARIA assertions
```

DOM comparison is against a **normalized** serialization (attribute order, whitespace) so trivial differences do not fail. A shared normalizer utility ships here as the one piece of code in the package.

## 5. Milestones

### M0.1 — Contract v0 draft
- [ ] Write the normative DOM spec (section 2) as `SPEC.md`, one assertion per rule.
- [ ] Define the stable id/anchor scheme (feeds editor + AI).
- [ ] Define `data-mode` semantics for the three modes.
- **Acceptance:** every rule in section 2 has a numbered normative statement and a rationale citing a DESIGN section.

### M0.2 — Schemas
- [ ] `document.schema.json`, `slide.schema.json`, and the `theme-aware` schema shape.
- [ ] Encode the 1:1 vocabulary constraint.
- **Acceptance:** a hand-written valid and invalid deck each validate/fail as expected under the schemas.

### M0.3 — Fixture suite + normalizer
- [ ] Ship the fixture directory format and the DOM normalizer utility.
- [ ] Author the first 5 fixtures: single slide, two slides, per-slide frontmatter, fragments, per-slide background.
- **Acceptance:** the normalizer is deterministic; fixtures are consumable by an external test runner (proven by a stub consumer test).

### M0.4 — Versioning + CI contract
- [ ] Publish `@emiljs/contract` to npm with semver; document the "supported contract range" pattern renderers use.
- [ ] Provide a CI-importable test helper that runs all fixtures against a renderer's `render(source) => DOM`.
- **Acceptance:** `@emiljs/core` (Stage 0) consumes the helper and turns fixtures green.

## 6. Testing

- The package's own tests validate the schemas and the normalizer.
- The real test value is downstream: the fixture suite is the shared oracle for `@emiljs/core` and `@emiljs/react` (DESIGN 5.5 behavior-compatibility). Adding a fixture here is how a behavior gets locked for both renderers at once.

## 7. Open questions (tracked here, resolved elsewhere)

- Final id/anchor scheme granularity (per-slide only, or per addressable element): needs the editor (Stage 7) and AI (Stage 8) requirements to fully settle; ship a per-slide + opt-in per-element scheme in v0.
- Whether `layout` is a contract-level attribute or purely a theme class (DESIGN 5.3): resolved with `@emiljs/themes` in Stage 2; keep it out of the normative DOM until then.
