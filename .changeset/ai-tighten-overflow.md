---
'@emiljs/ai': minor
'@emiljs/core': minor
---

Stage 8 (M8.c, part 2): add the `tighten-overflow` skill to `@emiljs/ai`, and `listItems` to `@emiljs/core`'s `inspectSlide`. The skill fixes slides that run past the fixed canvas by shrinking the slide's `font-size` token by the least that fits (down to a floor), else splitting the slide between blocks or list items, else reporting it. Layout is measured in a browser through the new `ctx.measure` seam and `createPageMeasurer`; what a smaller font would do is computed arithmetically from one measurement of word widths and then verified.
