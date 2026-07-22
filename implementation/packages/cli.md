# `@emiljs/cli`

The Node command-line front-end onto the contract: it builds decks (`md → html`), serves them with HMR during authoring, produces self-contained single-file output, and runs the exporters (PDF/PNG/PPTX, social cards). It is a leaf in the dependency graph (nothing depends on it) and a sibling of the React and Quarto front-ends (DESIGN 5.1).

**Design basis:** DESIGN 5.1 (author-side build, CLI as one front-end), 5.2 (static-first, self-contained output, export fidelity, PPTX via bounding box), 4 (export feature floor).

**Depends on:** `@emiljs/core` (parse/emit), `@emiljs/runtime` (bundles for deck mode), `@emiljs/themes` (resolves tokens), `@emiljs/contract` (types). **Depended on by:** nothing.

## 1. Responsibilities

1. **Build:** `emiljs build deck.md` → static HTML + linked CSS/JS/assets (the normal multi-file emit).
2. **Self-contained:** `--self-contained` → one `.html` with CSS in `<style>`, JS inlined, assets as data URIs (DESIGN 5.2). Off by default so ordinary builds stay lean/cacheable.
3. **Dev server + HMR:** `emiljs dev deck.md` → live preview, per-slide reload where possible (the Slidev pattern, RESEARCH; DESIGN 5.1).
4. **Exports:** PDF, PNG, PPTX, `ogImage:auto` social cards (DESIGN 5.2, section 4). Bring-your-own-browser (no bundled Chromium), the Marp approach (RESEARCH).

## 2. Command surface

```
emiljs build <input> [--out dir] [--self-contained] [--mode scroll|deck|print]
                     [--sanitize] [--theme name]
emiljs dev   <input> [--port] [--open]
emiljs export <input> --format pdf|png|pptx [--range] [--scale] [--out]
emiljs export <input> --og-image [auto|slide-n]
```

Deck-level options (e.g. `self-contained: true`, `autoplay`) also come from the document frontmatter (DESIGN 5.3); CLI flags override.

## 3. Architecture

The CLI is thin orchestration over `@emiljs/core` (the engine/tool split, Marp's headline idea, RESEARCH):
- **build:** `core.parse` → `themes.resolve` (token values) → `core.emit` → write files; inline everything when `--self-contained`.
- **dev:** a Vite dev server driving `core.parse`/`emit` with file watching; per-slide virtual modules so a single-slide edit reloads just that slide where feasible.
- **export:** drive a user-supplied browser (CDP / WebDriver BiDi, following Marp's dual protocol, RESEARCH) to snapshot the built artifact; PPTX is generated directly, not via screenshot (section 4).

### 3.1 Self-contained bundling (DESIGN 5.2)
Because the deck is static-first and the DOM is minimal, self-contained is a **bundling step over the same contract**, not a separate render path: CSS → `<style>`, runtime → `<script>`, assets → data URIs. Scroll/deck/print modes all still hold. Knobs to build: a per-asset opt-out and a size threshold above which an asset stays external (DESIGN 5.2 caveats).

### 3.2 Export fidelity (DESIGN 5.2)
- **PDF:** the print path is a thin `@media print` layer (from `@emiljs/core` base CSS); one slide = one page at the deck aspect ratio. No separate print engine (DESIGN 5.2).
- **PNG:** per-slide snapshot of the fixed box.
- **PPTX (editable, not image-per-slide):** the bounding box maps directly to PowerPoint's fixed-slide + absolutely-positioned-shapes-in-EMU model (DESIGN 5.2). Each element's canvas-unit position/size converts to EMUs; this is coordinate mapping, not layout reconstruction. This is what makes matching Marp's export bar tractable rather than aspirational.

## 4. Milestones

### M1.f — build + dev (Stage 1)
- [ ] `build` (multi-file emit) and `dev` (HMR) over `@emiljs/core`.
- [ ] Bundle `@emiljs/runtime` as the deck-mode enhancement; `--mode` selects default.
- **Acceptance:** `build` output opens with no server and navigates by scroll with JS off; `dev` reflects a single-slide edit without a full reload.

### M3.a — self-contained (Stage 3) ✅
- [x] `--self-contained`; per-asset opt-out (`data-inline="false"` / `noInline`); external-above-threshold knob (`--asset-inline-limit` / `assetInlineLimit`, default 100 KB, over-limit assets reported).
- **Acceptance (met):** the single file renders identically from `file://` with the network disabled; scroll/deck/print all work.

### M3.b — PDF/PNG (Stage 3) ✅
- [x] Bring-your-own-browser export through one `BrowserDriver` seam: `puppeteer-core` (CDP) shipped with no bundled Chromium; Playwright dev/CI-only. WebDriver BiDi is a future driver behind the same seam.
- **Acceptance (met):** PDF is the print path, one-slide-per-page and pixel-stable vs. on-screen; PNG snapshots the fixed box per slide at `--scale`.

### M3.c — PPTX + social cards (Stage 3) ✅ (PPTX at the floor)
- [x] EMU coordinate-mapping PPTX (1280px canvas → exact 9525 EMU/px; block-level text→text shapes, images→picture shapes, background mapped); `ogImage` (`auto`/`slide-N`, frontmatter or `--og-image`) → 1200×630 social card linked in the head.
- **Acceptance (met):** the PPTX opens in PowerPoint with editable shapes (text is text, images are images), not one image per slide; the og-image is a valid social card. PPTX fidelity beyond block level (inline runs, CSS effects, tables/SVG/code, non-16:9) is deferred and tracked in [#40](https://github.com/EmilHvitfeldt/emil.js/issues/40).

## 5. Testing

- Build determinism (same input → same output).
- Self-contained: an offline `file://` render test.
- Export: golden-file PDF/PNG comparison at multiple viewport sizes (proves scale-not-reflow); a PPTX structure assertion (shapes present, not a single image).
- A11y: axe-core on `build` output is a required check.

## 6. Open questions

- HMR granularity: how much of Slidev's per-slide virtual-module approach to adopt vs. a simpler whole-deck reload; start simple, optimize if authoring latency warrants.
- Whether PPTX lives here or in its own package given its size/complexity; **kept in-CLI for Stage 3** behind an internal module boundary (`src/export/pptx.ts` + `measure.ts`) so extraction is a directory move, revisit against the core-surface question (DESIGN 5.9). Deferred PPTX fidelity is tracked in [#40](https://github.com/EmilHvitfeldt/emil.js/issues/40).
