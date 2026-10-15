---
'@emiljs/ai': minor
---

Stage 8 (M8.c, part 1): add the `draft-from-outline` and `restyle` skills to `@emiljs/ai`. The draft skill has the model fill in a small structure per slide and composes the Markdown itself, so a reply cannot add styling, HTML or extra slides, and images become unfilled placeholders. The restyle skill changes the theme, tokens, variants and classes through the vocabulary only, directly or from an instruction the model answers from the theme's own names. The framework's vocabulary check now also covers the document's `style:`.
