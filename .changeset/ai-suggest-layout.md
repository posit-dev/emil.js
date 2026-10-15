---
'@emiljs/ai': minor
'@emiljs/core': minor
---

Add the `suggest-layout` skill to `@emiljs/ai`, and `blocks` (each top-level block's kind, heading level and classes) to `@emiljs/core`'s `inspectSlide`. The skill suggests a `variant` per slide with a reason, and a `.columns` split where it helps. A quote, an image, a lone heading and an existing `.columns` block are decided from the slide's structure with no model; the rest are chosen by the model from the theme's variant names. It reports only unless `apply` is set, and then writes only slide frontmatter and the columns wrapper.
