# `@emiljs/export`

Build-time exporters that turn a rendered deck into other document formats: PDF, PNG/JPEG per slide, and **editable** PPTX, with PPTX as the marquee target. This is **export out** (emil.js → other formats), the mirror image of `@emiljs/convert` (competitor → emil.js). It is a library the front-ends call, not a front-end itself: the CLI drives it, and Quarto or a future GUI can drive the same code.

**Design basis:** DESIGN 4 (export floor: match Marp's PPTX/PNG/outline bar only where fidelity is part of the wedge), 5.1 (build-time export is a later layer on the one pipeline, siblings to the emitters), 5.2 (the fixed non-reflowing canvas is what makes every export a snapshot of a size-independent box), and specifically DESIGN 5.2's PPTX note (PowerPoint's absolutely-positioned EMU model *is* the canvas, so editable PPTX is a coordinate mapping, not a layout reconstruction). Also DESIGN 3 ("bring-your-own-browser export, no bundled Chromium"; "pdf-lib for outlines, LibreOffice for editable PPTX").

**Depends on:** `@emiljs/core` (the emitter/serializer and the canvas geometry: slide aspect ratio, canvas units, element positions), `@emiljs/contract` (the DOM contract it reads positions from). **Depended on by:** `@emiljs/cli` (exposes the `export` command), and later `quarto-emiljs` and any GUI front-end. Notably does **not** depend on `@emiljs/runtime` or `@emiljs/react`: it exports the static artifact, never a JS-driven one (DESIGN 5.2).

## 1. Why this is cheap here (and hard elsewhere)

Every competitor's export path fights layout ambiguity: "does this deck reflow at the print width?" Because the emil.js slide is a hard bounding box in fixed canvas units that never reflows (DESIGN 5.2), an exporter reads one stable coordinate system and maps it onto the target format's coordinate system. Nothing about the output depends on viewport size. This is the single property that turns each of these from a separate rendering engine into a mapping:

- **PDF:** one slide → one page, page box = deck aspect ratio (already the Stage 0 print path).
- **PNG/JPEG:** a screenshot of a self-contained box, one per slide.
- **PPTX:** each element's `(x, y, w, h)` in canvas units → EMUs; text becomes native text boxes, images become native pictures. The bounding box does the layout work PowerPoint would otherwise need reconstructed.

## 2. Targets and routes

| Target | Route | Fidelity | Notes |
|---|---|---|---|
| **PDF** | headless browser print of the static artifact | pixel-identical to screen | Bring-your-own-browser (DESIGN 3): drive an already-installed Chrome/Chromium, no bundled binary. `pdf-lib` post-pass for the slide outline/bookmarks. |
| **PNG / JPEG** | headless browser screenshot per slide | pixel-identical | Same browser session as PDF; also the substrate for `ogImage:auto` social cards. |
| **PPTX (editable)** | direct emit from canvas geometry | native editable shapes | The marquee target. Text→text boxes, images→pictures, positions→EMUs. Not image-per-slide (that is Marp's ceiling and our differentiator). |
| **PPTX (fallback)** | LibreOffice headless (DESIGN 3) | editable, lower control | Escape hatch for content the direct emitter does not yet map; behind a flag. |
| **Keynote** | *(indirect)* PPTX → open in Keynote | import fidelity | No first-class path. Keynote has no open writer format; it imports PPTX natively. Documented, not built. |
| **Google Slides** | *(indirect)* PPTX → Drive/Slides API | import fidelity | Zero-effort: user imports the PPTX. Optional automated push is an integration concern (auth), composed on top, not core rendering. |

The load-bearing decision: **PPTX is the target that justifies this package.** PDF and PNG are near-free extensions of the print path; PPTX is where the canvas model buys something no competitor offers cheaply, and Keynote + Google Slides come along for free as PPTX consumers.

## 3. Architecture

```
static deck artifact (@emiljs/core output, static HTML+CSS)
  → PDF/PNG:  bring-your-own-browser  → print/screenshot → (pdf-lib outline pass)
  → PPTX:     canvas geometry model   → EMU coordinate mapping → OOXML (pptxgenjs)
                    │
                    └─ unmapped element → flagged, never silently dropped (mirrors convert's TODO rule)
```

Two families share the same input (the static artifact) but not the same engine:
- **Raster/print family (PDF, PNG, cards):** a browser renders the real CSS, so fidelity is automatic; the exporter orchestrates paging/screenshotting and post-processing.
- **Structural family (PPTX):** does *not* go through a browser. It reads the canvas geometry the core exposes and reconstructs native shapes, because "editable" means the output must carry structure a browser screenshot has thrown away.

The **no-silent-noop rule** from the export floor (DESIGN 4, 5.2) is enforced here the way `@emiljs/convert` enforces it for import: a PPTX element the direct emitter cannot map (e.g. an arbitrary CSS effect with no shape equivalent) produces a visible flagged marker or a documented rasterized-fallback element, never a silent drop.

## 4. What maps, what degrades

Best-effort with an explicit floor (DESIGN 4):

- **Maps cleanly to editable PPTX:** slide splitting, positioned text and headings (location helpers → EMU coordinates, DESIGN 5.6 / themes), images, background color/image, per-slide aspect, speaker notes.
- **Maps partially / flagged or rasterized:** complex CSS (gradients, filters, transforms beyond translate/scale), fragments (exported as their fully-revealed state per DESIGN 5.2, since nothing vanishes from export), math and syntax highlighting (rasterized region unless a text mapping exists).
- **Out of scope by design:** animations/transitions (a static format has no time axis; the print/export path holds the end state, DESIGN 5.2).

## 5. Package-boundary stance (open question, see §7)

Today the ROADMAP places export inside `@emiljs/cli` at Stage 3. This spec proposes extracting it because: (a) the CLI stays a thin front-end (DESIGN 5.1) rather than growing a browser-driver and an OOXML writer; (b) Quarto and a future GUI need the same exporters without shelling out to the CLI; (c) the browser-driver and `pptxgenjs`/`pdf-lib` dependencies are heavy and don't belong in the CLI's dependency surface for users who only build HTML. If the extraction is rejected, this document describes the export *module* within `@emiljs/cli` instead; the design content is unchanged either way.

## 6. Milestones (Stage 3)

### M3.a — PDF + outline
- [ ] Bring-your-own-browser print of the static artifact, one slide per page at deck aspect; `pdf-lib` outline pass.
- **Acceptance:** PDF is pixel-stable across viewport sizes (matches the Stage 0 print gate) and carries a per-slide bookmark outline; no Chromium is bundled.

### M3.b — PNG/JPEG + social cards
- [ ] Per-slide raster export; `ogImage:auto` card generation off the first/title slide.
- **Acceptance:** one image per slide at the deck's exact pixel dimensions; a generated OG card validates as a social preview.

### M3.c — Editable PPTX (direct emit)
- [ ] Canvas-units → EMU coordinate mapping; text→text box, image→picture, background, notes.
- **Acceptance:** the reference deck opens in PowerPoint as **editable shapes, not images** (this is the Stage 3 gate already named in ROADMAP §4); an unmapped element is visibly flagged, never silently dropped.

### M3.d — PPTX fallback + downstream docs
- [ ] LibreOffice-headless fallback behind a flag; documented Keynote and Google Slides import paths.
- **Acceptance:** a deck the direct emitter partially maps still produces a complete PPTX via fallback; the produced PPTX opens in Keynote and imports to Google Slides without manual repair.

## 7. Open questions

- **Package vs. CLI module (§5):** extract `@emiljs/export`, or keep it as a module of `@emiljs/cli`? Resolve before Stage 3 lands, using the Quarto/GUI reuse need as the tiebreaker.
- **How canvas geometry reaches the PPTX emitter:** does `@emiljs/core` expose element positions as a structured geometry model, or does the exporter compute them from the contract DOM + CSS? A structured model is cleaner but adds core surface (relates to DESIGN 5.9's core-surface line).
- **Which browser driver** for the bring-your-own-browser path (Playwright vs. CDP directly), given the "no bundled Chromium" constraint (DESIGN 3).
- **PPTX text fidelity ceiling:** how much CSS typography (line-height, letter-spacing, mixed inline styles) survives the EMU/text-box mapping before rasterizing is the honest choice.
- **Whether export is also an AI skill (DESIGN 5.11):** as with `@emiljs/convert`, this package is the deterministic path; `@emiljs/ai` may wrap it. Keep the logic here.

## 8. Testing

- **PDF/PNG:** pixel-stability across viewport sizes (reuses the Stage 0 print harness); outline presence assertion.
- **PPTX structural golden tests:** assert the generated OOXML contains native text/picture shapes at expected EMU coordinates (not embedded images) for the reference deck.
- **Round-trip sanity:** the direct-emit PPTX reopens in a headless LibreOffice and renders the expected slide count and element kinds.
- **No-silent-drop gate:** a deck with a deliberately unmappable element produces a greppable flag in the export report (mirrors `@emiljs/convert`'s coverage report).
- **Downstream smoke:** the produced PPTX imports to Google Slides / opens in Keynote without error (manual or scripted where an API allows).
