import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.argv[2];

/**
 * Each fixture: input markdown, the canonical slide markup (container children),
 * and expected schema/a11y outcomes. The container wrapper + the three mode
 * files are generated so they stay consistent (Stage 0 deck/print DOM differs
 * from scroll only by data-mode; windowing markers arrive in Stage 1).
 */
const fixtures = {
  '01-single-slide': {
    input: `# Hello\n\nWelcome to emil.js.\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Hello</h1>
<p data-emiljs-anchor="b1">Welcome to emil.js.</p>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  '02-two-slides': {
    input: `# One\n\n***\n\n# Two\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 2">
<h1 data-emiljs-anchor="b0">One</h1>
</section>
<section class="slide" id="s2" aria-roledescription="slide" aria-label="Slide 2 of 2">
<h1 data-emiljs-anchor="b0">Two</h1>
</section>`,
    schema: {
      document: { valid: true },
      slides: [{ valid: true }, { valid: true }],
    },
  },
  '03-per-slide-frontmatter': {
    input: `# Title slide\n\n***\n\n---\nclass: center, bold\nvariant: inverse\n---\n\n# Second\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 2">
<h1 data-emiljs-anchor="b0">Title slide</h1>
</section>
<section class="slide center bold" id="s2" data-variant="inverse" aria-roledescription="slide" aria-label="Slide 2 of 2">
<h1 data-emiljs-anchor="b0">Second</h1>
</section>`,
    schema: {
      document: { valid: true },
      slides: [{ valid: true }, { valid: true }],
    },
  },
  '04-steps': {
    input: `# Steps\n\n<ul>\n<li data-step>First</li>\n<li data-step data-step-at="2">Second</li>\n</ul>\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Steps</h1>
<div data-emiljs-anchor="b1">
<ul>
<li data-step>First</li>
<li data-step data-step-at="2">Second</li>
</ul>
</div>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  '05-per-slide-background': {
    input: `# Intro\n\n***\n\n---\nbackground: url(assets/city.jpg)\n---\n\n# Cover\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 2">
<h1 data-emiljs-anchor="b0">Intro</h1>
</section>
<section class="slide" id="s2" style="--slide-bg: url(assets/city.jpg)" aria-roledescription="slide" aria-label="Slide 2 of 2">
<h1 data-emiljs-anchor="b0">Cover</h1>
</section>`,
    schema: {
      document: { valid: true },
      slides: [{ valid: true }, { valid: true }],
    },
  },
  '06-per-slide-style': {
    input: `# Intro\n\n***\n\n---\nstyle:\n  header-color: "#e11d48"\n---\n\n# Styled\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 2">
<h1 data-emiljs-anchor="b0">Intro</h1>
</section>
<section class="slide" id="s2" style="--emiljs-header-color: #e11d48" aria-roledescription="slide" aria-label="Slide 2 of 2">
<h1 data-emiljs-anchor="b0">Styled</h1>
</section>`,
    schema: {
      document: { valid: true },
      slides: [{ valid: true }, { valid: true }],
    },
  },
  '07-background-and-style': {
    // `--slide-bg` is applied as `background-image` (SPEC A3, issue #76), so
    // its value is an image/gradient, not a plain color; a flat per-slide
    // color goes through `style: { bg }` instead (also exercised here).
    input: `# Intro\n\n***\n\n---\nbackground: "linear-gradient(#111, #222)"\nstyle:\n  header-color: "#fff"\n---\n\n# Cover\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 2">
<h1 data-emiljs-anchor="b0">Intro</h1>
</section>
<section class="slide" id="s2" style="--slide-bg: linear-gradient(#111, #222); --emiljs-header-color: #fff" aria-roledescription="slide" aria-label="Slide 2 of 2">
<h1 data-emiljs-anchor="b0">Cover</h1>
</section>`,
    schema: {
      document: { valid: true },
      slides: [{ valid: true }, { valid: true }],
    },
  },
  '08-document-style-and-aspect': {
    input: `---\naspect: 1.3333\nstyle:\n  accent: "#3b82f6"\n---\n\n# Wide\n`,
    containerStyle: '--emiljs-aspect: 1.3333; --emiljs-accent: #3b82f6',
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Wide</h1>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  '10-variant-list': {
    input: `# Intro\n\n***\n\n---\nvariant: [focus, wide]\n---\n\n# Treated\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 2">
<h1 data-emiljs-anchor="b0">Intro</h1>
</section>
<section class="slide" id="s2" data-variant="focus wide" aria-roledescription="slide" aria-label="Slide 2 of 2">
<h1 data-emiljs-anchor="b0">Treated</h1>
</section>`,
    schema: {
      document: { valid: true },
      slides: [{ valid: true }, { valid: true }],
    },
  },
  '09-element-scoped-style': {
    input: `# Intro\n\n***\n\n---\nstyle:\n  header-color: "#2563eb"\n  h2-color: "#e11d48"\n---\n\n# Blue heading\n\n## Crimson h2\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 2">
<h1 data-emiljs-anchor="b0">Intro</h1>
</section>
<section class="slide" id="s2" style="--emiljs-header-color: #2563eb; --emiljs-h2-color: #e11d48" aria-roledescription="slide" aria-label="Slide 2 of 2">
<h1 data-emiljs-anchor="b0">Blue heading</h1>
<h2 data-emiljs-anchor="b1">Crimson h2</h2>
</section>`,
    schema: {
      document: { valid: true },
      slides: [{ valid: true }, { valid: true }],
    },
  },
  '11-element-position': {
    input: `# Intro\n\n***\n\n# Positioned {left=10 top=5 width=40 height=20}\n\nIn flow.\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 2">
<h1 data-emiljs-anchor="b0">Intro</h1>
</section>
<section class="slide" id="s2" aria-roledescription="slide" aria-label="Slide 2 of 2">
<h1 data-emiljs-positioned="true" style="--emiljs-pos-x: 10%; --emiljs-pos-y: 5%; --emiljs-pos-w: 40%; --emiljs-pos-h: 20%" data-emiljs-anchor="b0">Positioned</h1>
<p data-emiljs-anchor="b1">In flow.</p>
</section>`,
    schema: {
      document: { valid: true },
      slides: [{ valid: true }, { valid: true }],
    },
  },
  '12-fenced-div': {
    input: `# Panes\n\n::: {.panes}\nLeft content\n\nRight content\n:::\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Panes</h1>
<div class="panes" data-emiljs-anchor="b1">
<p>Left content</p>
<p>Right content</p>
</div>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  '13-nested-fenced-div': {
    input: `# Nested\n\n:::: {.outer}\nBefore\n\n::: {.inner}\nInside\n:::\n\nAfter\n::::\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Nested</h1>
<div class="outer" data-emiljs-anchor="b1">
<p>Before</p>
<div class="inner">
<p>Inside</p>
</div>
<p>After</p>
</div>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  '14-tables': {
    input: `# Table\n\n| a | b | c |\n| :--- | :---: | ---: |\n| 1 | 2 | 3 |\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Table</h1>
<table data-emiljs-anchor="b1">
<thead>
<tr>
<th style="text-align:left">a</th>
<th style="text-align:center">b</th>
<th style="text-align:right">c</th>
</tr>
</thead>
<tbody>
<tr>
<td style="text-align:left">1</td>
<td style="text-align:center">2</td>
<td style="text-align:right">3</td>
</tr>
</tbody>
</table>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  '15-strikethrough': {
    input: `# Strikethrough\n\nThis is ~~wrong~~ correct.\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Strikethrough</h1>
<p data-emiljs-anchor="b1">This is <del>wrong</del> correct.</p>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  '16-task-lists': {
    input: `# Tasks\n\n- [x] done\n- [ ] not done\n- normal\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Tasks</h1>
<ul class="contains-task-list" data-emiljs-anchor="b1">
<li class="task-list-item"><input class="task-list-item-checkbox" checked="" disabled="" type="checkbox"> done</li>
<li class="task-list-item"><input class="task-list-item-checkbox" disabled="" type="checkbox"> not done</li>
<li>normal</li>
</ul>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  '17-definition-lists': {
    input: `# Definitions\n\nTerm\n: Definition one\n: Definition two\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Definitions</h1>
<dl data-emiljs-anchor="b1">
<dt>Term</dt>
<dd>Definition one</dd>
<dd>Definition two</dd>
</dl>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  '18-superscript-subscript': {
    input: `# Sup/Sub\n\n2^10^ and H~2~O\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Sup/Sub</h1>
<p data-emiljs-anchor="b1">2<sup>10</sup> and H<sub>2</sub>O</p>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  // 19-20: Quarto's aside/callout vocabulary needs no new core code
  // (implementation/CONTENT-TYPES.md, "needs mapping" group) — each is just
  // an arbitrary class on a fenced div (A14), an already-contracted mechanism
  // (see fixture 12). These fixtures make that Quarto-parity vocabulary
  // explicit and greppable rather than only provable by analogy to 12.
  '19-aside': {
    input: `# Aside\n\nMain content.\n\n::: {.aside}\nSide note.\n:::\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Aside</h1>
<p data-emiljs-anchor="b1">Main content.</p>
<div class="aside" data-emiljs-anchor="b2">
<p>Side note.</p>
</div>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  '20-callout': {
    input: `# Callout\n\n::: {.callout-note}\nThis is a note.\n:::\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Callout</h1>
<div class="callout-note" data-emiljs-anchor="b1">
<div class="callout-title">Note</div>
<p>This is a note.</p>
</div>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  // 22-23: media embeds are raw HTML (DESIGN §5.7's escape hatch), not new
  // markdown syntax — there is no `![video](...)`-style authoring sugar.
  // These fixtures pin the *trusted*-path (unsanitized) shape, matching every
  // other fixture here (`emit()` defaults `sanitize: false`); the sanitized
  // path (forced iframe `sandbox`, https-only `src`) is covered by
  // packages/core/test/markdown-constructs.test.ts instead, since sanitizing
  // is a `renderMarkdown` parameter, not a per-fixture contract variant.
  '22-video': {
    input: `# Video\n\n<video src="clip.mp4" controls>\n<source src="clip.webm" type="video/webm">\n</video>\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Video</h1>
<div data-emiljs-anchor="b1">
<video src="clip.mp4" controls>
<source src="clip.webm" type="video/webm">
</video>
</div>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  '23-iframe': {
    input: `# Embed\n\n<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ" width="560" height="315" allowfullscreen>\n</iframe>\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Embed</h1>
<div data-emiljs-anchor="b1">
<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ" width="560" height="315" allowfullscreen>
</iframe>
</div>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  // Grammar of Slides phase 1: a title-variant slide's heading/paragraph get
  // data-role emission (positional, no new syntax) *and* a per-slide style:
  // override of the new title-color token wins over its fallback chain
  // (title-color -> header-color -> fg), the same style:-beats-cascade
  // precedence 09-element-scoped-style already pins for h2-color.
  '24-content-role-style-override': {
    input: `# Intro\n\n***\n\n---\nvariant: title\nstyle:\n  title-color: "#b45309"\n---\n\n# Nord\n\nFour palettes, one arctic mood\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 2">
<h1 data-emiljs-anchor="b0">Intro</h1>
</section>
<section class="slide" id="s2" data-variant="title" style="--emiljs-title-color: #b45309" aria-roledescription="slide" aria-label="Slide 2 of 2">
<h1 data-emiljs-anchor="b0" data-role="title">Nord</h1>
<p data-emiljs-anchor="b1" data-role="subtitle">Four palettes, one arctic mood</p>
</section>`,
    schema: {
      document: { valid: true },
      slides: [{ valid: true }, { valid: true }],
    },
  },
  // issue #88: a slide can override the deck-level lang/dir, emitted directly
  // on its own `<section>` (ahead of the slide's own style attribute) so a
  // screen reader switches pronunciation for just that slide.
  '25-per-slide-lang-dir': {
    input: `# Title slide\n\n***\n\n---\nlang: ja\ndir: rtl\n---\n\n# Second\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 2">
<h1 data-emiljs-anchor="b0">Title slide</h1>
</section>
<section class="slide" id="s2" lang="ja" dir="rtl" aria-roledescription="slide" aria-label="Slide 2 of 2">
<h1 data-emiljs-anchor="b0">Second</h1>
</section>`,
    schema: {
      document: { valid: true },
      slides: [{ valid: true }, { valid: true }],
    },
  },
  '26-writing-mode': {
    input: `---\nwriting-mode: vertical-rl\n---\n\n# Title slide\n\n***\n\n---\nwriting-mode: horizontal-tb\n---\n\n# Second\n`,
    containerStyle: 'writing-mode: vertical-rl',
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 2">
<h1 data-emiljs-anchor="b0">Title slide</h1>
</section>
<section class="slide" id="s2" style="writing-mode: horizontal-tb" aria-roledescription="slide" aria-label="Slide 2 of 2">
<h1 data-emiljs-anchor="b0">Second</h1>
</section>`,
    schema: {
      document: { valid: true },
      slides: [{ valid: true }, { valid: true }],
    },
  },
  // issue #78: footer/date/slide-number chrome (SPEC A24), cascaded from
  // document `defaults` like any other per-slide key (issue #78's design
  // decision: no separate document-level mechanism). Slide 1 gets
  // footer+number from `defaults`; slide 2 adds its own literal `date` on top
  // of the cascaded footer/number; slide 3's own `footer: false` opts the
  // whole block out even though `slide-number` still cascades `true` to it.
  // `date: auto`'s build-time resolution isn't fixture-testable (non-
  // deterministic across regen runs); it's covered by a core unit test
  // instead. `preWrapped: true` since the footer div must be emitted as a
  // sibling of `.emiljs-surface`, not inside it (A24) -- `wrapSurface`'s
  // single-capture regex would otherwise wrap both into one surface.
  '27-footer-date-slide-number': {
    input: `---\ndefaults:\n  footer: "Acme Corp"\n  slide-number: true\n---\n\n# Intro\n\n***\n\n---\ndate: "2024-01-01"\n---\n\n# Second\n\n***\n\n---\nfooter: false\n---\n\n# Third\n`,
    preWrapped: true,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 3">
<div class="emiljs-surface">
<h1 data-emiljs-anchor="b0">Intro</h1>
</div>
<div class="emiljs-footer">
<span class="emiljs-footer-text">Acme Corp</span>
<span class="emiljs-slide-number">1 / 3</span>
</div>
</section>
<section class="slide" id="s2" aria-roledescription="slide" aria-label="Slide 2 of 3">
<div class="emiljs-surface">
<h1 data-emiljs-anchor="b0">Second</h1>
</div>
<div class="emiljs-footer">
<span class="emiljs-footer-text">Acme Corp</span>
<span class="emiljs-footer-date">2024-01-01</span>
<span class="emiljs-slide-number">2 / 3</span>
</div>
</section>
<section class="slide" id="s3" aria-roledescription="slide" aria-label="Slide 3 of 3">
<div class="emiljs-surface">
<h1 data-emiljs-anchor="b0">Third</h1>
</div>
</section>`,
    schema: {
      document: { valid: true },
      slides: [{ valid: true }, { valid: true }, { valid: true }],
    },
  },
  // 28-30: bundled columns/rows split primitive (issue #79), authored via
  // A14's nested fenced-div wrapper -- no new core/contract mechanism, just
  // a `{.class}` fence around a `{.class}` fence, same shape 13 already
  // proves for an unnamed pair. 29 exercises the ratio path, A13's `width`
  // attribute already expressible on a fenced div. 30 nests `.columns`
  // inside `.row` (the "arbitrary grid" combination the user's own
  // `quarto-revealjs-rows` extension calls out).
  '28-columns': {
    input: `# Columns\n\n:::: {.columns}\n::: {.column}\nLeft\n:::\n\n::: {.column}\nRight\n:::\n::::\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Columns</h1>
<div class="columns" data-emiljs-anchor="b1">
<div class="column">
<p>Left</p>
</div>
<div class="column">
<p>Right</p>
</div>
</div>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  '29-rows': {
    input: `# Rows\n\n:::: {.rows}\n::: {.row width=60}\nTop\n:::\n\n::: {.row}\nBottom\n:::\n::::\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Rows</h1>
<div class="rows" data-emiljs-anchor="b1">
<div class="row" data-emiljs-positioned="true" style="--emiljs-pos-w: 60%">
<p>Top</p>
</div>
<div class="row">
<p>Bottom</p>
</div>
</div>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  '30-columns-in-row': {
    input: `# Grid\n\n:::::: {.rows}\n::::: {.row}\nTop\n:::::\n\n::::: {.row}\n:::: {.columns}\n::: {.column}\nBottom left\n:::\n\n::: {.column}\nBottom right\n:::\n::::\n:::::\n::::::\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Grid</h1>
<div class="rows" data-emiljs-anchor="b1">
<div class="row">
<p>Top</p>
</div>
<div class="row">
<div class="columns">
<div class="column">
<p>Bottom left</p>
</div>
<div class="column">
<p>Bottom right</p>
</div>
</div>
</div>
</div>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  '31-placeholder-block': {
    input: `# {placeholder="Click to add a title"}\n\nIn flow.\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-placeholder="true" data-emiljs-placeholder-text="Click to add a title" data-emiljs-anchor="b0"></h1>
<p data-emiljs-anchor="b1">In flow.</p>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  '32-placeholder-image-empty-src': {
    input: `![Click to add a picture](){placeholder="Click to add a picture"}\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<p data-emiljs-anchor="b0"><img src="" alt="Click to add a picture" data-emiljs-placeholder="true" data-emiljs-placeholder-text="Click to add a picture"></p>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  '33-placeholder-image-nonempty-src': {
    input: `![Click to add a picture](real.jpg){placeholder="Click to add a picture"}\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<p data-emiljs-anchor="b0"><img src="real.jpg" alt="Click to add a picture"></p>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  '34-layout-name-frontmatter': {
    input: `# Title slide\n\n***\n\n---\nlayout-name: "Two Content"\n---\n\n# Content\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 2">
<h1 data-emiljs-anchor="b0">Title slide</h1>
</section>
<section class="slide" id="s2" aria-roledescription="slide" aria-label="Slide 2 of 2">
<h1 data-emiljs-anchor="b0">Content</h1>
</section>`,
    schema: {
      document: { valid: true },
      slides: [{ valid: true }, { valid: true }],
    },
  },
  // issue #85: an image-only paragraph (A26) immediately followed by a
  // `{.caption}`-marked paragraph merges into one `<figure>`/`<figcaption>`
  // block (SPEC A29) -- `.caption` is consumed, not passed through as a
  // literal class on the figcaption.
  '35-figure-caption': {
    input: `# Figure\n\n![A view of the bay](bay.jpg)\n\nThe bay at sunset {.caption}\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Figure</h1>
<figure data-emiljs-anchor="b1"><img src="bay.jpg" alt="A view of the bay">
<figcaption>The bay at sunset</figcaption>
</figure>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  // issue #189: logo chrome (SPEC A30), cascaded from document `defaults`
  // like footer/date/slide-number (#78/A24). Slide 1 gets the cascaded logo
  // with its default decorative `alt=""`; slide 2 overrides `logo-alt` on
  // top of the cascaded `logo`; slide 3's own `logo: false` opts out even
  // though it would otherwise inherit from `defaults`. `preWrapped: true`
  // since the logo img must be emitted as a sibling of `.emiljs-surface`,
  // not inside it (A30) -- `wrapSurface`'s single-capture regex would
  // otherwise wrap it into the surface.
  '36-logo': {
    input: `---\ndefaults:\n  logo: "acme.svg"\n---\n\n# Intro\n\n***\n\n---\nlogo-alt: "Acme Corp"\n---\n\n# Second\n\n***\n\n---\nlogo: false\n---\n\n# Third\n`,
    preWrapped: true,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 3">
<div class="emiljs-surface">
<h1 data-emiljs-anchor="b0">Intro</h1>
</div>
<img class="emiljs-logo" src="acme.svg" alt="" fetchpriority="low">
</section>
<section class="slide" id="s2" aria-roledescription="slide" aria-label="Slide 2 of 3">
<div class="emiljs-surface">
<h1 data-emiljs-anchor="b0">Second</h1>
</div>
<img class="emiljs-logo" src="acme.svg" alt="Acme Corp" fetchpriority="low">
</section>
<section class="slide" id="s3" aria-roledescription="slide" aria-label="Slide 3 of 3">
<div class="emiljs-surface">
<h1 data-emiljs-anchor="b0">Third</h1>
</div>
</section>`,
    schema: {
      document: { valid: true },
      slides: [{ valid: true }, { valid: true }, { valid: true }],
    },
  },
  // issue #207: `rotate` is A13's independently-optional fifth axis, emitted
  // as `--emiljs-pos-r` alongside `--emiljs-pos-w`/`-h` on the same image
  // block -- not a separate mechanism, so this fixture pairs it with a size
  // attribute on one block (rotation only) and tests `rotate` alone on
  // another (so an un-rotated-but-positioned block never gets a stray
  // `--emiljs-pos-r`).
  '37-element-rotation': {
    input: `# Intro\n\n***\n\n# Rotated {left=10 top=5 width=40 height=20 rotate=15}\n\n# Only position {left=5 top=5 width=30 height=10}\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 2">
<h1 data-emiljs-anchor="b0">Intro</h1>
</section>
<section class="slide" id="s2" aria-roledescription="slide" aria-label="Slide 2 of 2">
<h1 data-emiljs-positioned="true" style="--emiljs-pos-x: 10%; --emiljs-pos-y: 5%; --emiljs-pos-w: 40%; --emiljs-pos-h: 20%; --emiljs-pos-r: 15deg" data-emiljs-anchor="b0">Rotated</h1>
<h1 data-emiljs-positioned="true" style="--emiljs-pos-x: 5%; --emiljs-pos-y: 5%; --emiljs-pos-w: 30%; --emiljs-pos-h: 10%" data-emiljs-anchor="b1">Only position</h1>
</section>`,
    schema: {
      document: { valid: true },
      slides: [{ valid: true }, { valid: true }],
    },
  },
  '38-element-opacity': {
    input: `# Intro\n\n***\n\n# Faded {left=10 top=5 width=40 height=20 opacity=0.5}\n\n# Only position {left=5 top=5 width=30 height=10}\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 2">
<h1 data-emiljs-anchor="b0">Intro</h1>
</section>
<section class="slide" id="s2" aria-roledescription="slide" aria-label="Slide 2 of 2">
<h1 data-emiljs-positioned="true" style="--emiljs-pos-x: 10%; --emiljs-pos-y: 5%; --emiljs-pos-w: 40%; --emiljs-pos-h: 20%; --emiljs-pos-o: 0.5" data-emiljs-anchor="b0">Faded</h1>
<h1 data-emiljs-positioned="true" style="--emiljs-pos-x: 5%; --emiljs-pos-y: 5%; --emiljs-pos-w: 30%; --emiljs-pos-h: 10%" data-emiljs-anchor="b1">Only position</h1>
</section>`,
    schema: {
      document: { valid: true },
      slides: [{ valid: true }, { valid: true }],
    },
  },
  // issue #210: `flip` is A13's independently-optional sixth axis, emitted as
  // up to two `--emiljs-pos-flip-x`/`-flip-y` properties (one per
  // `transform: scale*()` function) rather than a single property carrying
  // the authored enum verbatim -- so this fixture covers all three
  // non-`none` values (`horizontal`/`vertical`/`both`) on three separate
  // blocks, each paired with a size attribute, plus a fourth block proving
  // `flip` alone (no size) still only emits the flip properties.
  '39-element-flip': {
    input: `# Intro\n\n***\n\n# Flipped X {left=5 top=5 width=20 height=10 flip=horizontal}\n\n# Flipped Y {left=30 top=5 width=20 height=10 flip=vertical}\n\n# Flipped both {left=55 top=5 width=20 height=10 flip=both}\n\n# Only flip {flip=horizontal}\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 2">
<h1 data-emiljs-anchor="b0">Intro</h1>
</section>
<section class="slide" id="s2" aria-roledescription="slide" aria-label="Slide 2 of 2">
<h1 data-emiljs-positioned="true" style="--emiljs-pos-x: 5%; --emiljs-pos-y: 5%; --emiljs-pos-w: 20%; --emiljs-pos-h: 10%; --emiljs-pos-flip-x: -1" data-emiljs-anchor="b0">Flipped X</h1>
<h1 data-emiljs-positioned="true" style="--emiljs-pos-x: 30%; --emiljs-pos-y: 5%; --emiljs-pos-w: 20%; --emiljs-pos-h: 10%; --emiljs-pos-flip-y: -1" data-emiljs-anchor="b1">Flipped Y</h1>
<h1 data-emiljs-positioned="true" style="--emiljs-pos-x: 55%; --emiljs-pos-y: 5%; --emiljs-pos-w: 20%; --emiljs-pos-h: 10%; --emiljs-pos-flip-x: -1; --emiljs-pos-flip-y: -1" data-emiljs-anchor="b2">Flipped both</h1>
<h1 data-emiljs-positioned="true" style="--emiljs-pos-flip-x: -1" data-emiljs-anchor="b3">Only flip</h1>
</section>`,
    schema: {
      document: { valid: true },
      slides: [{ valid: true }, { valid: true }],
    },
  },
  // issue #209: `crop` is A13's independently-optional seventh axis,
  // image-only and resolved into a `transform: scale(...)`/`transform-origin`
  // pair (`--emiljs-pos-crop-sx`/`-sy`/`-ox`/`-oy`) applied to the image
  // itself, not the block's own position box -- a render-time CSS transform
  // against the original file, never a re-encoded cropped copy. This fixture
  // covers a symmetric crop (centered origin) and an asymmetric one
  // (off-center origin) each paired with a size attribute, plus a third block
  // proving `crop` alone (no size) still only emits the crop properties.
  '40-element-crop': {
    input: `# Intro\n\n***\n\n::: {left=5 top=5 width=30 height=20 crop=25,0,25,0}\n![A wide vista](city.svg)\n:::\n\n::: {left=40 top=5 width=30 height=20 crop=0,0,50,0}\n![A wide vista](city.svg)\n:::\n\n::: {crop=10,10,10,10}\n![A wide vista](city.svg)\n:::\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 2">
<h1 data-emiljs-anchor="b0">Intro</h1>
</section>
<section class="slide" id="s2" aria-roledescription="slide" aria-label="Slide 2 of 2">
<div data-emiljs-positioned="true" style="--emiljs-pos-x: 5%; --emiljs-pos-y: 5%; --emiljs-pos-w: 30%; --emiljs-pos-h: 20%; --emiljs-pos-crop-sx: 2; --emiljs-pos-crop-sy: 1; --emiljs-pos-crop-ox: 50%; --emiljs-pos-crop-oy: 50%" data-emiljs-anchor="b0">
<p><img src="city.svg" alt="A wide vista"></p>
</div>
<div data-emiljs-positioned="true" style="--emiljs-pos-x: 40%; --emiljs-pos-y: 5%; --emiljs-pos-w: 30%; --emiljs-pos-h: 20%; --emiljs-pos-crop-sx: 2; --emiljs-pos-crop-sy: 1; --emiljs-pos-crop-ox: 0%; --emiljs-pos-crop-oy: 50%" data-emiljs-anchor="b1">
<p><img src="city.svg" alt="A wide vista"></p>
</div>
<div data-emiljs-positioned="true" style="--emiljs-pos-crop-sx: 1.25; --emiljs-pos-crop-sy: 1.25; --emiljs-pos-crop-ox: 50%; --emiljs-pos-crop-oy: 50%" data-emiljs-anchor="b2">
<p><img src="city.svg" alt="A wide vista"></p>
</div>
</section>`,
    schema: {
      document: { valid: true },
      slides: [{ valid: true }, { valid: true }],
    },
  },
  // issue #172: the editor-only `locked` hint (SPEC A13 on a block, A32 on a
  // slide) is inert -- consumed or ignored, never emitted onto the DOM.
  '41-locked': {
    input: `# Intro {locked=true}\n\n***\n\n---\nlocked: true\n---\n\n::: {left=5 top=5 width=30 height=20 locked=true}\nBrand mark\n:::\n\nBody text\n\n***\n\n::: {locked=true}\n- one\n- two\n:::\n\n::: {locked=true}\n$$\nx^2\n$$\n:::\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 3">
<h1 data-emiljs-anchor="b0">Intro</h1>
</section>
<section class="slide" id="s2" aria-roledescription="slide" aria-label="Slide 2 of 3">
<div data-emiljs-positioned="true" style="--emiljs-pos-x: 5%; --emiljs-pos-y: 5%; --emiljs-pos-w: 30%; --emiljs-pos-h: 20%" data-emiljs-anchor="b0">
<p>Brand mark</p>
</div>
<p data-emiljs-anchor="b1">Body text</p>
</section>
<section class="slide" id="s3" aria-roledescription="slide" aria-label="Slide 3 of 3">
<div data-emiljs-anchor="b0">
<ul>
<li>one</li>
<li>two</li>
</ul>
</div>
<div data-emiljs-anchor="b1">
<p>$$
x^2
$$</p>
</div>
</section>`,
    schema: {
      document: { valid: true },
      slides: [{ valid: true }, { valid: true }, { valid: true }],
    },
  },
  // issue #173: `hidden` is a rendered hint -- a block's `hidden=true` becomes
  // `data-emiljs-hidden="true"` (A13), a slide's `hidden: true` the same
  // attribute on its section (A33); the CSS, not the DOM shape, hides it.
  '42-hidden': {
    input: `# Intro {hidden=true}\n\nBody text\n\n***\n\n---\nhidden: true\n---\n\n::: {left=5 top=5 width=30 height=20 hidden=true}\nDraft box\n:::\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 2">
<h1 data-emiljs-hidden="true" data-emiljs-anchor="b0">Intro</h1>
<p data-emiljs-anchor="b1">Body text</p>
</section>
<section class="slide" id="s2" data-emiljs-hidden="true" aria-roledescription="slide" aria-label="Slide 2 of 2">
<div data-emiljs-hidden="true" data-emiljs-positioned="true" style="--emiljs-pos-x: 5%; --emiljs-pos-y: 5%; --emiljs-pos-w: 30%; --emiljs-pos-h: 20%" data-emiljs-anchor="b0">
<p>Draft box</p>
</div>
</section>`,
    schema: {
      document: { valid: true },
      slides: [{ valid: true }, { valid: true }],
    },
  },
  // SPEC A34: a fenced block whose info string is `{=html}` is raw HTML,
  // passed through verbatim (blank lines included), inside a wrapper `<div>`
  // that carries the block's anchor so the editor can select it. Trusted-path
  // shape, as in 22-23.
  '43-raw-html-fence': {
    input:
      '# Widget\n\n```{=html}\n<div class="w">\n\n<span>a</span>\n\n</div>\n```\n\nAfter\n',
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Widget</h1>
<div data-emiljs-anchor="b1">
<div class="w">

<span>a</span>

</div>
</div>
<p data-emiljs-anchor="b2">After</p>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  // SPEC A36: `$...$` / `$$...$$` are recognized with Pandoc's rules, but with
  // no renderMath hook (this fixture runs without one) every formula is its own
  // source text, a display block is an anchored paragraph, and currency such as
  // `$5` is untouched. The same markup with a hook is covered in core's tests.
  '44-math-unhooked': {
    input: '# Math\n\nCosts $5 and $x^2$.\n\n$$\ny < 1\n$$\n',
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Math</h1>
<p data-emiljs-anchor="b1">Costs $5 and $x^2$.</p>
<p data-emiljs-anchor="b2">$$
y &lt; 1
$$</p>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  // issue #187: video and iframe slide backgrounds (SPEC A37). The generated
  // `div.emiljs-bg` is the first child of the slide, before the surface, so
  // `preWrapped: true` (as for the logo, A30). Slide 3 has no background.
  '45-background-video-iframe': {
    input: `# Plain\n\n***\n\n---\nbackground-video: "loop.mp4"\n---\n\n# Video\n\n***\n\n---\nbackground-iframe: "https://example.com/embed"\n---\n\n# Iframe\n`,
    preWrapped: true,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 3">
<div class="emiljs-surface">
<h1 data-emiljs-anchor="b0">Plain</h1>
</div>
</section>
<section class="slide" id="s2" aria-roledescription="slide" aria-label="Slide 2 of 3">
<div class="emiljs-bg" aria-hidden="true">
<video src="loop.mp4" autoplay muted loop playsinline tabindex="-1"></video>
</div>
<div class="emiljs-surface">
<h1 data-emiljs-anchor="b0">Video</h1>
</div>
</section>
<section class="slide" id="s3" aria-roledescription="slide" aria-label="Slide 3 of 3">
<div class="emiljs-bg" aria-hidden="true">
<iframe src="https://example.com/embed" title="" sandbox="allow-scripts allow-same-origin allow-popups allow-presentation" tabindex="-1"></iframe>
</div>
<div class="emiljs-surface">
<h1 data-emiljs-anchor="b0">Iframe</h1>
</div>
</section>`,
    schema: {
      document: { valid: true },
      slides: [{ valid: true }, { valid: true }, { valid: true }],
    },
  },
  // 46-48: Quarto callout attributes (SPEC A38, issue #266).
  '46-callout-title': {
    input: `# Titles\n\n::: {.callout-tip}\n## Tip with *Title*\nHeading form.\n:::\n\n::: {.callout-warning title="Careful"}\nAttribute form.\n:::\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Titles</h1>
<div class="callout-tip" data-emiljs-anchor="b1">
<div class="callout-title">Tip with <em>Title</em></div>
<p>Heading form.</p>
</div>
<div class="callout-warning" data-emiljs-anchor="b2">
<div class="callout-title">Careful</div>
<p>Attribute form.</p>
</div>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  '47-callout-collapse': {
    input: `# Collapse\n\n::: {.callout-note collapse="true"}\n## Closed\nHidden until opened.\n:::\n\n::: {.callout-caution collapse="false"}\nOpen, default title.\n:::\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Collapse</h1>
<details class="callout-note" data-emiljs-anchor="b1">
<summary class="callout-title">Closed</summary>
<p>Hidden until opened.</p>
</details>
<details class="callout-caution" data-emiljs-anchor="b2" open>
<summary class="callout-title">Caution</summary>
<p>Open, default title.</p>
</details>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  '48-callout-appearance': {
    input: `---\ncallout-appearance: simple\n---\n\n# Appearance\n\n::: {.callout-note}\nDeck default.\n:::\n\n::: {.callout-note appearance="minimal" icon=false}\nMinimal, no title.\n:::\n\n::: {.callout-important appearance="default" icon=false}\nDefault, no icon.\n:::\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Appearance</h1>
<div class="callout-note" data-callout-appearance="simple" data-emiljs-anchor="b1">
<div class="callout-title">Note</div>
<p>Deck default.</p>
</div>
<div class="callout-note" data-callout-appearance="minimal" data-callout-icon="false" data-emiljs-anchor="b2">
<p>Minimal, no title.</p>
</div>
<div class="callout-important" data-callout-icon="false" data-emiljs-anchor="b3">
<div class="callout-title">Important</div>
<p>Default, no icon.</p>
</div>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  // 49: Quarto tabsets (SPEC A40, issue #391).
  '49-panel-tabset': {
    input: `# Tabs\n\n::: {.panel-tabset}\n## First\nOne.\n\n## Second\nTwo.\n:::\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Tabs</h1>
<div class="panel-tabset" data-emiljs-anchor="b1">
<div class="emiljs-tabpanel">
<h2>First</h2>
<p>One.</p>
</div>
<div class="emiljs-tabpanel">
<h2>Second</h2>
<p>Two.</p>
</div>
</div>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  // 50-52: speaker notes (SPEC A42, issue #77).
  '50-speaker-notes': {
    input: `# Notes\n\nVisible.\n\n::: notes\nSay this **first**.\n\n- Mention the benchmark\n:::\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Notes</h1>
<p data-emiljs-anchor="b1">Visible.</p>
<aside class="emiljs-notes" hidden="hidden" data-emiljs-anchor="b2">
<p>Say this <strong>first</strong>.</p>
<ul>
<li>Mention the benchmark</li>
</ul>
</aside>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  '51-speaker-notes-shown': {
    input: `---\nshow-notes: true\n---\n\n# Notes\n\n::: notes\nOn the slide.\n:::\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Notes</h1>
<aside class="emiljs-notes" data-emiljs-anchor="b1">
<p>On the slide.</p>
</aside>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  '52-speaker-notes-stripped': {
    input: `---\nnotes: false\n---\n\n# Notes\n\nVisible.\n\n::: notes\nNever shipped.\n:::\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Notes</h1>
<p data-emiljs-anchor="b1">Visible.</p>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  '53-bracketed-span': {
    input: `# Spans\n\nAn [underlined]{style="text-decoration: underline"}, [red]{style="color: red"} and [highlighted]{.hl style="background-color: yellow"} word.\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Spans</h1>
<p data-emiljs-anchor="b1">An <span style="text-decoration: underline">underlined</span>, <span style="color: red">red</span> and <span class="hl" style="background-color: yellow">highlighted</span> word.</p>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  // SPEC A8: `.step` and the bare `at` key. Elements sharing a number are one
  // step; the runtime, not the DOM, computes the final numbering (A8), so the
  // markup only carries the author's own `data-step`/`data-step-at`.
  '54-step-numbering': {
    input: `# Steps\n\n- First {.step at=1}\n- Second {.step at=1}\n- Third {.step}\n- Fourth {.step at=5}\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Steps</h1>
<ul data-emiljs-anchor="b1">
<li data-step data-step-at="1">First</li>
<li data-step data-step-at="1">Second</li>
<li data-step>Third</li>
<li data-step data-step-at="5">Fourth</li>
</ul>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  // SPEC A45: `count` (a multi-step element), `reveal=none` (state without
  // hiding), `for` (an empty gate that names a target) and a free-form
  // `data-step-*` payload. The DOM only carries the author's own markers; the
  // runtime derives states and numbering (A8, A44).
  '55-step-constructs': {
    input: `# Constructs\n\n- Code {.step count=3}\n- Kept {.step reveal=none}\n- Shared {.step at=1 data-step-turn=4}\n\n::: {.step for="#spot"}\n:::\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Constructs</h1>
<ul data-emiljs-anchor="b1">
<li data-step data-step-count="3">Code</li>
<li data-step data-step-reveal="none">Kept</li>
<li data-step-turn="4" data-step data-step-at="1">Shared</li>
</ul>
<div data-step data-step-for="#spot" data-emiljs-anchor="b2"></div>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  // SPEC A46, A47: a deck that lists an extension (`extensions:`) and uses the
  // fence it handles. The extension is `fixtureExtension` in `src/fixtures.ts`;
  // a renderer that cannot supply it skips this fixture (`requires.json`). The
  // handler's output replaces the code block and sits in a wrapper that carries
  // the block's A12 anchor; the second fence has no handler and stays a plain
  // code block.
  '56-extension-fence': {
    input: `---\nextensions:\n  - fixture-shout\n---\n\n# Extension\n\n\`\`\`shout\nhello <world>\n\`\`\`\n\n\`\`\`text\nplain\n\`\`\`\n`,
    requires: { extensions: ['fixture-shout'] },
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Extension</h1>
<div data-emiljs-anchor="b1">
<p class="ext-fixture-shout" data-ext-fixture-shout="loud">HELLO &lt;WORLD&gt;</p>
</div>
<pre><code class="language-text" data-emiljs-anchor="b2">plain
</code></pre>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
  '57-table-sizing': {
    input: `# Sized\n\n::: {left=10 top=30 width=80 height=50 tbl-colwidths="[70,30]" tbl-rowheights="[40,60]"}\n| A | B |\n|---|---|\n| 1 | 2 |\n:::\n`,
    body: `<section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 1">
<h1 data-emiljs-anchor="b0">Sized</h1>
<div data-emiljs-anchor="b1" data-emiljs-positioned="true" style="--emiljs-pos-x: 10%; --emiljs-pos-y: 30%; --emiljs-pos-w: 80%; --emiljs-pos-h: 50%">
<table>
<colgroup>
<col style="--emiljs-col-w: 70%" />
<col style="--emiljs-col-w: 30%" />
</colgroup>
<thead>
<tr style="--emiljs-row-h: 40">
<th>A</th>
<th>B</th>
</tr>
</thead>
<tbody>
<tr style="--emiljs-row-h: 60">
<td>1</td>
<td>2</td>
</tr>
</tbody>
</table>
</div>
</section>`,
    schema: { document: { valid: true }, slides: [{ valid: true }] },
  },
};

/**
 * Wraps each slide's content in `div.emiljs-surface` (SPEC A4/A9): the one
 * generated, non-authored element `section.slide` contains, carrying the
 * fixed-basis layout that's `transform: scale`'d to fit the viewport
 * (base.css, issue #231). Applied as a post-process over the fixtures' own
 * literal `body` strings above (rather than rewriting all ~20 of them by
 * hand) since slide sections never nest, so a single non-greedy pass is
 * unambiguous.
 */
function wrapSurface(body) {
  return body.replace(
    /(<section[^>]*>)\n([\s\S]*?)(<\/section>)/g,
    (_m, open, inner, close) =>
      `${open}\n<div class="emiljs-surface">\n${inner}</div>\n${close}`,
  );
}

function container(mode, body, containerStyle) {
  const style = containerStyle ? ` style="${containerStyle}"` : '';
  return `<div class="emiljs" data-mode="${mode}" lang="en" dir="ltr" tabindex="0"${style}>
<div class="emiljs-live" aria-live="polite" aria-atomic="true"></div>
${body}
</div>
`;
}

const a11y = {
  axe: 'pass',
  requiredRegions: true,
  _note:
    'Structural ARIA (labeled slide regions + live region) is asserted by the conformance helper for every fixture. Real axe-core runs against the rendered artifact in Phase D.',
};

for (const [name, fx] of Object.entries(fixtures)) {
  const dir = join(ROOT, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'input.md'), fx.input);
  const wrappedBody = fx.preWrapped ? fx.body : wrapSurface(fx.body);
  for (const mode of ['scroll', 'deck', 'print']) {
    writeFileSync(
      join(dir, `expected.${mode}.html`),
      container(mode, wrappedBody, fx.containerStyle),
    );
  }
  writeFileSync(
    join(dir, 'schema-results.json'),
    JSON.stringify(fx.schema, null, 2) + '\n',
  );
  writeFileSync(join(dir, 'a11y.json'), JSON.stringify(a11y, null, 2) + '\n');
  if (fx.requires) {
    writeFileSync(
      join(dir, 'requires.json'),
      JSON.stringify(fx.requires, null, 2) + '\n',
    );
  }
}

console.log('wrote', Object.keys(fixtures).length, 'fixtures to', ROOT);
