# @emiljs/ai

AI authoring skills for emil.js: discrete, composable operations over the parser, not a monolithic "AI mode". A skill edits a parsed `Deck`, and the framework serializes it, checks it and derives the diff, so every change lands as a clean, reviewable diff of the Markdown source. Skills sit above `@emiljs/core`: the static-first artifact never depends on them.

This package is the framework (Stage 8, M8.a). It ships one reference skill, `reorder-slides`. The wedge skills (accessibility repair, translation) and the authoring skills come next. For agents that edit Markdown directly, see the `skills/emiljs` agent skill pack at the repository root.

## Running a skill

```ts
import { reorderSlides, runSkillOnSource } from '@emiljs/ai';

const result = await runSkillOnSource(reorderSlides, source, {
  from: 3,
  to: 1,
});

result.source; // the new Markdown
result.changes; // [{ kind: 'moved', from: 3, to: 1 }]
result.lines; // { added: 6, removed: 6 }
```

`runSkill(skill, deck, input, ctx)` is the same thing over an already parsed `Deck`.

`runSkill` guarantees, for every skill:

- **Input is validated** against the skill's `inputSchema` (`INVALID_INPUT`).
- **The output re-parses and round-trips** through `@emiljs/core` (`REPARSE_FAILED`, `NOT_IDEMPOTENT`).
- **Vocabulary is checked.** Slides the skill added or modified may only use the theme's `class`, `variant` and `style:` names, validated with ajv against `generateThemeSchema()` from `@emiljs/themes` (`VOCABULARY`). Pre-existing names on untouched slides are not the skill's fault and are not checked. Pass `ctx.vocabulary` for a custom theme.
- **The diff is derived, not reported.** `changes` is computed from the before and after decks (`moved`, `added`, `removed`, `modified`, `document`), so a skill cannot misreport what it changed.

Errors are `SkillError`s with a `code` to switch on.

## Writing a skill

```ts
import type { Skill } from '@emiljs/ai';

export const mySkill: Skill<{ slide: number }, null> = {
  name: 'my-skill',
  description: 'One sentence an agent reads to decide whether to use this.',
  inputSchema: {
    type: 'object',
    required: ['slide'],
    properties: { slide: { type: 'integer' } },
  },
  async run(deck, input, ctx) {
    // Return a new Deck. Never patch strings; edit the structure.
    return { deck, output: null };
  },
};
```

A skill that generates text asks for the model with `requireModel(ctx)`, which throws `NO_MODEL` when the host passed none. `ctx.model` is a single `complete(request): Promise<string>`: where the model runs (local or hosted) is the host's concern and is never baked into a skill.

Skills return a `Deck` built from `@emiljs/core`'s structural helpers (`moveSlide`, `insertSlideAfter`, `removeSlide`, `moveBlock`, ...). A skill that changes a slide's `frontmatter` does not need to keep `config`, `id` or `blocks` in step: `runSkill` re-derives them by parsing the serialized result.

## Discovery

`listSkills()` returns each registered skill's `name`, `description` and `inputSchema`, enough to build a tool definition for an agent. `getSkill(name)` looks one up.

## Testing a skill

Run it with `runSkillOnSource` and a fake `ctx.model`: the framework checks above then apply to your skill's output for free. Assert `result.changes` and `result.lines` to pin down that the edit is surgical.
