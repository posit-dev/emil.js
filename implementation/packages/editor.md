# `@emiljs/editor`

The direct-manipulation WYSIWYG layer: drag to reposition, resize/rotate handles, in-place text editing, per-element property tweaks. It is `quarto-revealjs-editable` in spirit but native and built against the contract rather than bolted onto a foreign runtime (DESIGN 5.8). It ships **above** the core so the static-first, zero-JS baseline is never compromised (DESIGN 5.2/5.8): a deck stays a portable static artifact and direct manipulation is an authoring-time enhancement, not a runtime dependency.

**Design basis:** DESIGN 5.8 (engineered-for-from-the-start, layered above core; parser write-back; vocabulary-targeted property edits), 5.2 (bounding box makes drag tractable), 5.5 (fits the React renderer), 3 (write-back principle).

**Depends on:** `@emiljs/react` (host that owns the DOM + reconciliation), `@emiljs/core` (parser + serialize for write-back), `@emiljs/themes` (vocabulary for property edits), `@emiljs/contract` (stable id/anchor scheme). **Depended on by:** nothing.

## 1. Why this is tractable (the invariants the core owes it, DESIGN 5.8)

The core carries the invariants; the feature lives here:
- **Fixed bounding-box canvas (DESIGN 5.2):** an element's position/size are absolute in canvas units and never reflow, so "drop it here" has one unambiguous meaning identical on screen, in print, and in export. Dragging on a reflowing layout has no stable target; on this canvas it does.
- **Parser write-back (DESIGN 3, 5.8):** edits go through `@emiljs/core.parse`/`serialize` and the stable id/anchor scheme (DESIGN 5.1 contract), never regex patching (contrast Slidev's `v-drag` debounced regex replacement, RESEARCH). A dragged element maps back to its source node; the edit lands as a clean `.md`/`.qmd` diff.
- **Vocabulary-targeted edits (DESIGN 5.6):** a property edit writes back a `class`/`variant` selection or a scoped token override, staying inside "select from the vocabulary"; raw injection (DESIGN 5.7) is the escape hatch only when needed.

## 2. Architecture

Runs on `@emiljs/react` (which already owns the DOM and gets reconciliation on live edits for free, the same infrastructure as the Quarto collaborative-writer path, DESIGN 5.5/5.8):
- **Manipulation handles** overlay the rendered slide, operating in canvas units. During a live drag/resize, avoid re-querying `getBoundingClientRect`/`offsetHeight` each frame: those force synchronous layout reflow and cause thrash under continuous interaction. The [`chenglou/pretext`](https://github.com/chenglou/pretext) pattern fits here: measure text/segment widths once via canvas `measureText()`, cache them, and drive the hot path (position/size/wrap during the drag) with pure arithmetic over the cached widths. The fixed bounding-box canvas (constant `--emiljs-basis`, never reflowing) is what makes a one-time measurement stay valid throughout the interaction.
- **Edit → structure:** a manipulation mutates the parsed `Deck` (position/size/class/token), not the DOM directly.
- **Structure → source:** `@emiljs/core.serialize` re-emits Markdown; the stable ids anchor the diff.
- **Re-render:** the React renderer reconciles the changed subtree.

## 3. Milestones (Stage 7)

### M7.a — Selection + property edits
- [ ] Select an element by its stable id; edit `class`/`variant`/token via UI; write back.
- **Acceptance:** a property change writes a `class`/`variant`/token edit (not ad-hoc inline CSS) and produces a minimal source diff.

### M7.b — Drag/resize
- [ ] Drag-to-reposition and resize handles in canvas units; write back position/size.
- **Acceptance:** dragging an element yields a clean, reviewable diff in the source and re-renders identically at every viewport size (bounding-box guarantee, DESIGN 5.2).

### M7.c — In-place text editing
- [ ] Edit text content in place; write back through the parser.
- **Acceptance:** edited text round-trips through `parse`/`serialize` with a minimal diff.

## 4. Testing

- Every edit path asserts: (1) write-back goes through the parser, (2) the diff is minimal/reviewable, (3) re-render is identical.
- No-regression: the underlying deck remains a valid static artifact (the editor never mutates the shipped output, only the source).

## 5. Open questions

- Per-element id/anchor granularity (DESIGN 5.1 contract open question): the editor is a primary driver of how fine the id scheme must be; feed requirements back to `@emiljs/contract`.
- Whether editor ships bundled or as an extension (DESIGN 5.8/5.9): extension-shaped, above the core; confirm with the core-surface decision.
