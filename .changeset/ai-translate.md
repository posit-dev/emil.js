---
'@emiljs/ai': minor
'@emiljs/core': minor
---

Stage 8 (M8.b, part 2): add the `translate` skill to `@emiljs/ai`, and `texts` to `@emiljs/core`'s `inspectSlide`. The skill translates a deck's prose while code, math, link targets, attribute spans and raw HTML are protected behind markers, checks each reply against the text it replaces, splices it back into the exact source lines, and puts back any slide whose rendered structure changed. It sets `lang`, and `dir: rtl` for right-to-left languages. `inspectSlide().texts` lists every run of inline Markdown with the source lines to find it in.
