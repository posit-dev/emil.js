---
'@emiljs/react': minor
'@emiljs/core': minor
'@emiljs/contract': patch
---

Stage 4 (M4.a): add the official `@emiljs/react` renderer with static render parity.

- New `@emiljs/react` package: `Deck` and `Slide` components render the identical contract DOM as the vanilla emitter, verified against the shared `@emiljs/contract` conformance oracle for every fixture in every mode. Server-rendering to the static artifact (SSR/SSG, react.md §6) is the same path.
- `@emiljs/core`: extract framework-neutral rendering primitives (`renderMarkdown`, `slideStyleEntries`, `containerStyleEntries`, `slideClasses`, `slideVariant`, `slideAriaLabel`, `StyleEntry`) into `render.ts` as the single source of truth both renderers consume, so they cannot drift. `emit.ts` output is byte-identical.
- `@emiljs/contract`: the normalizer now canonicalizes `style` attribute values (declaration spacing/order) so the string emitter and React's style-object serialization compare equal.
