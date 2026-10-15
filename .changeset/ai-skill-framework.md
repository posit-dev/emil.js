---
'@emiljs/ai': minor
---

Stage 8 (M8.a): add `@emiljs/ai`, the AI skills framework. A `Skill` edits a parsed `Deck`; `runSkill` validates the input, serializes the result through `@emiljs/core`, checks it round-trips and uses only the theme's vocabulary (ajv over `generateThemeSchema`), and derives the structural and line diff. Ships the `reorder-slides` reference skill, a skill registry, and the `SkillContext` model seam.
