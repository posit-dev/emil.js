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
- **Vocabulary is checked.** Slides the skill added or modified may only use the theme's `class`, `variant` and `style:` names, validated with ajv against `generateThemeSchema()` from `@emiljs/themes` (`VOCABULARY`). Pre-existing names on untouched slides are not the skill's fault and are not checked. Pass `ctx.vocabulary` for a custom theme: `themeVocabulary(css)` from `@emiljs/themes` reads the variants the theme's CSS styles (its `[data-variant~="x"]` selectors, on top of the bundled starter set), so `draft`, `restyle` and `suggest-layout` choose from the theme's own variants and a typo of one is still rejected.
- **The diff is derived, not reported.** `changes` is computed from the before and after decks (`moved`, `added`, `removed`, `modified`, `document`), so a skill cannot misreport what it changed.

Errors are `SkillError`s with a `code` to switch on.

## Skills

| Skill | What it does | Needs a model |
| --- | --- | --- |
| `reorder-slides` | Move one slide. The reference skill. | No |
| `a11y-repair` | Find and repair accessibility problems (below). | For alt text only |
| `translate` | Translate a deck, keeping its structure (below). | Yes |
| `draft-from-outline` | Turn an outline into a first-draft deck (below). | Yes |
| `restyle` | Change theme, tokens, variants and classes (below). | Only for an `instruction` |
| `tighten-overflow` | Fix slides that overflow the canvas (below). | No, but a measurer |
| `suggest-layout` | Suggest a variant and columns split per slide (below). | For slides the structure does not decide |

### a11y-repair

`auditDeck(deck)` finds problems deterministically (no model): missing, filename-like (`chart.png`) and "image of ..." alt text, heading levels that skip (counted across the whole deck, since the slides are one page to a screen reader), slides with no heading, and positioned blocks (`{left= top=}`) whose source order differs from their visual order. `a11yRepair` repairs what has an automatic repair:

- **Alt text** is written by the model, one request per image, with the slide's heading and text as context and the image attached (`ModelRequest.attachments`; the host resolves `src` against the deck's folder). The model may answer `DECORATIVE`, which leaves the alt text empty. The edit replaces one label in place and is verified by re-reading the slide.
- **Heading levels** that jump are lowered to one below the previous heading, so h1, h4, h5 becomes h1, h2, h3. Underlined (setext) headings are reported, not changed.
- **Reading order** reorders the positioned blocks top to bottom then along the row (right to left in an `rtl` deck), leaving every other block in its slot. It does nothing when positioned blocks overlap, because source order is also stacking order.

Without a model the alt findings stay unresolved and the other repairs still run. `fix` limits which repairs run (`alt`, `heading-order`, `reading-order`) and `slides` limits the slides. Not covered: colour contrast, which needs the resolved theme colours, and a missing slide heading, which needs a person.

axe-core cannot see a missing alt on a plain Markdown image, because emil.js always emits `alt=""` and axe reads that as decorative. The skill's alt repair matters for content images regardless, and axe does catch the clearest case, an image that is a link's only content (`link-name`), which is what the skill's accessibility gate (`pnpm --filter @emiljs/ai test:e2e`) checks, along with `heading-order`.

### translate

```ts
await runSkillOnSource(translate, source, { to: 'ar', glossary: { 'emil.js': 'emil.js' } }, { model });
```

A translated deck must be the same deck, so the model never sees a document. It gets runs of prose (a heading, a paragraph, a table cell, an image's alt text, a placeholder prompt, the deck title and footer) with everything that is not prose replaced by numbered markers: code, math, link targets, `{...}` attribute spans (so `{.step}` and `{left=5}` survive), raw HTML tags and bare URLs. Fenced code and raw HTML blocks are never sent. Each reply is checked against the text it replaces (every marker exactly once, the same number of lines) and spliced back into the exact source lines it came from. A run whose reply fails the check is asked for once more, then left in the source language and reported in `output.unresolved`. A slide whose rendered structure changes anyway (a tag added or lost) is put back untouched.

`lang` is set to the target, and `dir: rtl` for a right-to-left language (`ar`, `he`, `fa`, `ur`, `yi` and the other RTL scripts); a deck that was right to left is returned to left to right for a left-to-right target. A slide's own `lang` or `dir` override is left alone. `glossary` maps terms to a fixed translation (or to themselves, to keep them). Math that spans lines is not translated (it is left as it is and reported). The accessibility gate (`pnpm --filter @emiljs/ai test:e2e`) renders a deck translated to Arabic and checks the slides, headings, images, links and list items are unchanged and the page is right to left.

### draft-from-outline

```ts
await runSkillOnSource(draftFromOutline, '', { outline, slides: 12, audience: 'engineers' }, { model });
```

The model does not write Markdown. It fills in a small structure per slide (a layout, a title, subtitle, text, bullets, two columns, a quote, an image to come) and the skill composes the Markdown from it, so every slide has valid syntax and uses only a layout the theme names (`ctx.vocabulary.variants`, default the bundled `title`, `section`, `content`, `statement`, `media`, plus a `columns` layout that composes a `.columns` split; one that is not in the list becomes a content slide). Each field is flattened to a line, stripped of `{...}` attribute spans and HTML tags, and kept from starting a block of its own, so a reply cannot add styling, raw HTML or extra slides. Images are never invented: a slide that wants one gets an unfilled picture placeholder whose alt text says what belongs there. Slides are added after the ones already there, or replace an empty deck (`parse('')`). The deck `title` is set if it has none, and `lang` if given.

### restyle

```ts
await runSkillOnSource(restyle, source, {
  theme: ['dark', './brand.css'],
  style: { accent: '#0f766e' },
  slides: [{ slide: 0, variant: 'title' }],
});
await runSkillOnSource(restyle, source, { instruction: 'Make it dark with a teal accent' }, { model });
```

Changes the document `theme` and `style:` tokens (merged into the ones already there) and each listed slide's `variant`, `class` (both replace) and `style:` (merged), and nothing else: never raw CSS, never the Markdown. Explicit changes are checked by `runSkill` against the theme vocabulary (a name outside it fails with `VOCABULARY`). With an `instruction` the model chooses from the vocabulary, which is put in the prompt and in the reply schema; whatever it makes up (a token, class, variant or theme that does not exist, a value that is not a plain colour, length or font, a slide that is not there) is dropped and listed in `output.rejected`, and the rest is applied. Explicit input overrides the model's choice.

### tighten-overflow

```ts
import { chromium } from 'playwright';
import { createPageMeasurer, runSkillOnSource, tightenOverflow } from '@emiljs/ai';

const page = await (await chromium.launch()).newPage();
const css = [coreBaseCss, themeRulesCss, vocabularyCss, themeCss].join('\n'); // as the build links them
await runSkillOnSource(tightenOverflow, source, { minScale: 0.75 }, { measure: createPageMeasurer(page, { css }) });
```

The canvas is a fixed box and overflow is clipped, so content past its bottom is lost in the slide, in print and in export. This skill finds those slides and applies the smallest fix, in order:

1. **Shrink the slide's `font-size` token** by the least that fits, down to `minScale` (default 0.75; below that type stops being readable from the back of a room). Only the slide's own frontmatter changes.
2. **Split the slide** into as few slides as fit, at a block boundary or between list items, repeating a leading heading on each piece. Turn this off with `split: false`.

What is left over is reported in `output.unresolved` with why (typically one block or image taller than the slide) and the slide is not changed.

It measures in a real browser through `ctx.measure`, so `@emiljs/ai` itself stays browser-free. `createPageMeasurer(page, { css })` works with any Playwright- or Puppeteer-like page (`setContent` and `evaluate`) and needs the deck's stylesheet. The canvas is a constant size, so one measurement is valid at every viewport. What is measured, once per round, is each top-level block's span and, for each run of text, the width of every word (canvas `measureText()`, the browser's own font engine). What a smaller font would do is then arithmetic: every size on a slide is in `em` of its font size and the padding is not, so shrinking by `k` is the same as laying out at the original size in a box `1/k` as wide and scaling by `k`, and only the line wraps change, which is a loop over the word widths. Fixed content (an image) does not shrink; code and tables shrink in proportion. Predictions match the browser to about a pixel in the tests, and the result is measured again anyway: a shrink that did not quite fit is tightened and tried once more, and anything still over is reported.

### suggest-layout

```ts
const { output } = await runSkillOnSource(suggestLayout, source, {}, { model });
// output.suggestions: [{ slide: 2, variant: 'statement', reason: '...', source: 'structure' }, ...]
await runSkillOnSource(suggestLayout, source, { apply: true }, { model });
```

Suggests a `variant` for each slide from what it holds, with a short reason, and a `.columns` split where a slide falls into two parallel groups. It reports only: the deck is unchanged until `apply: true`, so a human reviews the diff, and what is written is slide frontmatter plus the `.columns` wrapper lines (no text changes). Obvious cases are decided from the parsed blocks and need no model: a slide that is one blockquote is `statement`, one image is `media`, a lone heading is `section` (`title` on the first slide) and the first slide's heading and subtitle line is `title`. Every other slide goes to the model, which chooses from `ctx.vocabulary.variants` (default the bundled set, also in the reply schema) and may give `columnsAt`, the block where the second column starts. Without a model those slides are listed in `output.undecided`. A slide that already has a fitting variant, or that is an ordinary content slide with none, is left alone. Hidden and empty slides are skipped. A variant outside the vocabulary, a split that leaves a column empty or that is on a slide with a wrapper already, and a slide the model was not asked about are dropped and listed in `output.rejected`. `slides` limits the run to some slides. The browser gate (`pnpm --filter @emiljs/ai test:e2e`) renders a deck before and after applying and checks every word and list item is kept and the two columns sit side by side inside the slide.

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
