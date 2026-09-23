---
'@emiljs/editor': patch
---

Fix in-place text editing (issue #57/#129): double-clicking a block to edit it now places the caret where the user actually clicked, instead of always jumping to the end of the text. `DragResizeOverlay`'s `onEditRequest` now reports the double-click's own viewport coordinates, and `BlockTextEditor` accepts a `caretPoint` prop it resolves to a DOM position via `caretRangeFromPoint`/`caretPositionFromPoint`, falling back to the end of the text when there's no point or it resolves outside the editable element.
