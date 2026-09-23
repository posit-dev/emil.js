---
'@emiljs/runtime': patch
---

Fix deck-mode keyboard navigation (`ArrowLeft`/`ArrowRight`/`ArrowUp`/`ArrowDown`/space/Home/End) hijacking keystrokes meant for a focused editable element: `resolveKey` now ignores navigation keys when the event's target is `contentEditable` (or inside a `contentEditable` ancestor, e.g. `@emiljs/editor`'s in-place text editing, issue #57/#129) or a form field (`input`/`textarea`/`select`). This is shared logic used by both the vanilla runtime and `@emiljs/react`'s deck controller, so the fix applies to both.
