---
'@emiljs/ai': minor
'@emiljs/core': minor
---

Stage 8 (M8.b, part 1): add the `a11y-repair` skill to `@emiljs/ai` and `inspectSlide` to `@emiljs/core`. The skill finds and repairs missing or filename-like alt text (written by the model), heading levels that skip, and positioned blocks whose source order differs from their visual order; `auditDeck` finds them without a model. `inspectSlide` returns a slide's images, headings and block positions with source line ranges, read from the same token stream as the renderer. `ModelRequest` gains `attachments` so a skill can hand the model an image.
