# `quarto-emiljs`

The Quarto output format extension: a new `format: emiljs` that renders `.qmd` to the `emil.js` HTML contract, sitting alongside `format: revealjs` rather than layering on it (DESIGN 5.7, referred to as section 6 throughout the design). `emil.js` is standalone-first; Quarto is an optional, supported way in, not the foundation. The core library depends on Quarto in no way; this package depends on the contract.

**Design basis:** DESIGN 5.7 (Quarto as optional front-end onto the contract; Pandoc mapping; a11y wedge fixes Quarto revealjs gaps), 5.5 (React renderer as the collaborative-writer integration point), 5.3 (native syntax diverges from Pandoc's `---` splitting, mapped in the template/Lua layer).

**Depends on:** the `emil.js` HTML contract (via a bundled runtime + themes), `@emiljs/runtime`, `@emiljs/themes`. **Depended on by:** nothing (a leaf front-end).

## 1. Responsibilities

1. A Quarto extension (`_extension.yml`, template, Lua filters, a bundled `emil.js` runtime) that maps Pandoc's heading/`---` slide structure onto the contract (DESIGN 5.7).
2. Keep `.qmd` authors in the standard Quarto pipeline: a real adoption path for the R/Quarto ecosystem, with no core dependency on Quarto.
3. Demonstrably close the a11y/i18n gaps the Quarto `revealjs` format inherits from reveal (DESIGN 5.7, the concrete reason to reach for this format).
4. Wire the React renderer (DESIGN 5.5) as the integration point for Quarto's React-based collaborative-writer / fast-preview infrastructure.

## 2. Architecture

A converter-by-template, not a core change (DESIGN 5.7):
- **Pandoc → contract mapping** in Lua filters + a Pandoc template. Pandoc splits on headings and produces its own HTML; the filters remap that onto the minimal `emil.js` contract DOM. The native `***` separator (DESIGN 5.3) is *not* shared with Pandoc's `---` splitting: the Quarto path adapts to the contract in the template/Lua layer (DESIGN 5.3, 5.7).
- **Frontmatter mapping:** Quarto/Pandoc YAML → the document + per-slide config vocabulary (DESIGN 5.3). `theme`, `variant`, `class`, `autoplay` map onto the same cascade (`@emiljs/themes`).
- **Bundled runtime + themes:** the extension ships a prebuilt `@emiljs/runtime` + `@emiljs/themes` so a rendered `.qmd` is a working deck with no separate install.

## 3. Milestones (Stage 5)

### M5.a — Extension skeleton + mapping
- [ ] `_extension.yml`, template, Lua filters mapping headings/frontmatter to the contract.
- **Acceptance:** a `.qmd` renders to a conformant deck (passes the relevant `@emiljs/contract` assertions on the emitted HTML).

### M5.b — Cascade + vocabulary mapping
- [ ] Map Quarto YAML onto document/per-slide config and the theme cascade.
- **Acceptance:** `theme`/`variant`/`class`/`autoplay` set in `.qmd` frontmatter behave as in native authoring.

### M5.c — Wedge demonstration
- [ ] Verify the a11y/i18n defaults survive the Quarto path.
- **Acceptance:** the axe-core + reduced-motion + RTL checks that fail on `format: revealjs` pass on `format: emiljs` for the same content (the demonstrable adoption reason, DESIGN 5.7).

### M5.d — React fast-preview hook (optional within stage)
- [ ] Wire `@emiljs/react` as the live-preview renderer for the collaborative-writer path.
- **Acceptance:** a live edit reconciles rather than reloads (DESIGN 5.5).

## 4. Testing

- Render a representative `.qmd` and run it through the `@emiljs/contract` conformance assertions.
- The wedge comparison test (revealjs fails / emiljs passes) is the signature check.

## 5. Open questions

- How much of Quarto's revealjs feature surface authors will expect mapped (columns, callouts, incremental): map the feature-floor subset (DESIGN 4) first; flag the rest as TODO like the converters do (DESIGN 7).
- Distribution: Quarto extension registry + `emilhvitfeldt.com` listing (there is a project skill for exactly this flow); handle at release time.
