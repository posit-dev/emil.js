---
'@emiljs/editor': minor
---

True in-place rich-text editing (issue #57/#129): double-clicking a selected block now makes the block's own already-rendered DOM element directly `contentEditable`, in place -- there is no separate overlay field or duplicate text, and native bold/italic/links/lists work as the browser's own contentEditable behavior. On blur, the edited HTML is converted to Markdown via a new `turndown`-based `elementToMarkdown` (`richText.ts`) and spliced into the block's source line range through the existing parser write-back (`replaceBlockText` + `editSlide`) -- never regex-patching.

A block wrapped in a fenced div (a drag/resize position wrapper, SPEC A13, or an author-written `::: {.panes}` container, issue #117/#120) renders as a bare `<div>`, which Turndown has no rule for; when that wrapper has exactly one element child, the child becomes the contentEditable node instead and the wrapper's own opening fence line is restored around the converted Markdown (new `isFencedWrapper`/`wrapBlockText` helpers). A wrapper with an ambiguous (zero or multiple) child shape falls back to plain-text editing of its raw Markdown source, still on the real node, in place.

`DragResizeOverlay` gained an `editingAnchor` prop so the block currently being text-edited becomes click-through (its drag handle no longer intercepts clicks meant to place a cursor in the real element) and hides its resize handles. It also no longer commits a spurious `::: {left=...}` position wrapper (visibly nudging the block) from a click that involved no intentional drag: a click's pointerdown/pointerup rarely land on the *exact* same pixel (mouse/trackpad jitter), so this is a small px-distance threshold, not exact-equality, on the raw pointer movement.

The block-geometry measurement `DragResizeOverlay` uses for its drag handles is extracted into a shared `useBlockBoxes` hook.
