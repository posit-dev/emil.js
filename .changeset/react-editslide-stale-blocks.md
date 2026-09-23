---
'@emiljs/react': patch
---

Fix a correctness bug in `editSlide`: it updated a slide's `source` but never recomputed its `blocks` (SPEC A12) line-range map, so a second edit to the same slide (a repeat drag/resize, or an in-place text edit after one) spliced against stale, pre-edit line numbers and could corrupt the source. `editSlide` now recomputes `blocks` from the new source on every edit.
