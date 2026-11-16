# Content-type matrix (Quarto-parity scope)

Companion to `implementation/ROADMAP.md` / `STATUS.md` and a working doc for the content-type test-coverage plan. Scope decision: emil.js is planning to work closely with Quarto, so everything Quarto's reveal.js format (`quarto.org/docs/presentations/revealjs`) and Markdown basics (`quarto.org/docs/authoring/markdown-basics`) support is in scope and should eventually be tested (`packages/contract/fixtures`, `packages/core/test`) and documented as supported. This doc tracks what each construct needs and in what order, not whether it's wanted.

Engine facts as of this writing (`packages/core/src/render.ts`): `new MarkdownIt('commonmark', { html: true, typographer: true })`, `md.enable(['table', 'strikethrough', 'replacements', 'smartquotes'])`, plus `markdown-it-attrs`, `markdown-it-container`, `markdown-it-task-lists`, `markdown-it-deflist`, `markdown-it-sup`, `markdown-it-sub`. Tables, strikethrough, typographer, task lists, definition lists, and superscript/subscript are all now **Done** (see entries below) — the "needs enable" and first "needs plugin" groups from the original sequencing are complete. `sanitize-html`'s `allowedTags` (`render.ts`) now includes `div`/`figure`/`figcaption` (issue #83) and `video`/`source`/`iframe` (issue #187's media-embed work); `audio` and emoji shortcodes remain unimplemented (no plugin registered).

Status legend:

- **Core** — works today, only needs a test.
- **Core sugar (done)** — emil.js-specific, already implemented (existing SPEC.md A-series), only needs a test.
- **Done** — landed as part of this content-type effort (fixture + unit test); see the entry for what's tested and where.
- **Needs enable** — a markdown-it built-in rule the `commonmark` preset turned off; turning it back on is a one-line options change.
- **Needs plugin** — no built-in rule exists; requires a markdown-it plugin dependency.
- **Needs mapping** — no new dependency, just confirm existing sugar (fenced divs, attrs) already covers it and write the fixture.
- **Needs hook** — requires a new emitter extension point plus an external renderer (KaTeX, a highlighter, Mermaid); bigger than a plugin, per `implementation/packages/core.md`'s "math/highlighting are emitter hooks" note.
- **Needs sanitizer** — the construct's output tag(s) aren't in `allowedTags` yet, regardless of how the HTML is produced.
- **Open (non-Quarto)** — not covered by Quarto's reveal.js docs, so still a genuine yes/no call, not a scheduled item.

## Text-level constructs

- **Headings h1-h6** — Core. _Quarto MD basics, reveal.js, Slidev._ Plain content headings; emil.js splits slides on `***` (`packages/core/src/preparse.ts`), not on heading level like Quarto/reveal.js, so headings inside a slide are just content here, not a boundary.
- **Emphasis / strong / inline code** — Core. _Quarto MD basics._
- **Strikethrough (`~~x~~`)** — Done. _Quarto MD basics._ `md.enable(['strikethrough'])` (`packages/core/src/render.ts`); retagged from markdown-it's default `<s>` to `<del>` to match the sanitizer's existing allow-list. Fixture: [`15-strikethrough`](../packages/contract/fixtures/15-strikethrough); unit tests: `packages/core/test/markdown-constructs.test.ts`.
- **Superscript / subscript (`^x^` / `~x~`)** — Done. _Quarto MD basics._ `markdown-it-sup` / `markdown-it-sub` (`packages/core/src/render.ts`); `sup`/`sub` added to the sanitizer's `allowedTags`. Fixture: [`18-superscript-subscript`](../packages/contract/fixtures/18-superscript-subscript); unit tests: `packages/core/test/markdown-constructs.test.ts`.
- **Small caps / underline / highlight spans** — Needs plugin. _Quarto MD basics._ Pandoc-style bracketed spans (`[text]{.smallcaps}`); check overlap with `markdown-it-attrs`' span syntax before adding a new plugin.
- **Hard/soft line breaks** — Core. _Quarto MD basics._ markdown-it default `breaks: false` matches CommonMark hard-break-via-backslash; confirm current option value in a test rather than assume.
- **Smart en/em dashes, typographer quotes** — Done. _Quarto MD basics._ `typographer: true` plus `md.enable(['replacements', 'smartquotes'])` (`packages/core/src/render.ts`, both rules are otherwise absent from the `commonmark` preset's core-rule list, not just gated by the option). Unit test: `packages/core/test/markdown-constructs.test.ts`. Note: this changes straight `'`/`"` to curly quotes everywhere, including inside existing deck content (see `packages/cli/test/export.test.ts`'s `deck-custom` fixture, updated for this).
- **Raw HTML passthrough** — Core, needs sanitizer follow-through. _Quarto MD basics (raw blocks)._ `html: true` is set; passthrough is gated per-element by `allowedTags`/`allowedAttributes`, tracked per-tag below.
- **Raw HTML fence (`{=html}`)** — Done (SPEC A34). _Quarto MD basics (raw blocks), Pandoc raw attribute._ A fenced block whose info string is exactly `{=html}` is raw HTML that may contain blank lines (a bare HTML block ends at the first one); same sanitizer policy as any HTML block. Block form only: the inline `` `…`{=html} `` form is not recognized. A top-level fence is anchored in a wrapper `<div>`, and so is a bare raw HTML block that draws something, so the editor lists and moves both; a bare block that draws nothing (a comment, `<style>`, `<script>`) stays unanchored.

## Links, images, media

- **Links (inline, relative, anchor)** — Core. _Quarto MD basics._
- **Images with alt text** — Core. _Quarto MD basics, reveal.js._
- **Image captions (`figure`/`figcaption`)** — Done. _Quarto MD basics._ An image-only paragraph (A26) immediately followed by a `{.caption}`-marked paragraph merges into `<figure><img>…<figcaption>…</figcaption></figure>` (SPEC A29, `packages/core/src/render.ts`'s `wrapImageCaptions`); `.caption` is consumed, not passed through as a literal class. `figure`/`figcaption` were already in the sanitizer's `allowedTags` (issue #83). Fixture: [`35-figure-caption`](../packages/contract/fixtures/35-figure-caption); unit tests: `packages/core/test/render.test.ts`.
- **Video embeds** — Done (raw HTML, no authoring sugar). _Quarto reveal.js, reveal.js._ `<video>`/`<source>` added to the sanitizer's `allowedTags`/`allowedAttributes` (SPEC A21); same trust level as other allowed tags, no scheme restriction. Quarto's `{{< video >}}` shortcode is a separate, Pandoc-level authoring convenience not addressed here — emil.js supports the underlying raw `<video>` HTML only. Fixture: [`22-video`](../packages/contract/fixtures/22-video); unit tests: `packages/core/test/markdown-constructs.test.ts`. The block renders inside an anchored wrapper `<div>` (SPEC A34), so the fixture carries it.
- **IFrame embeds** — Done (raw HTML, no authoring sugar). _Quarto reveal.js, reveal.js._ `<iframe>` added with an asymmetric, stricter policy than `video` (SPEC A21): `src` restricted to `https`, `sandbox` always forced to a fixed non-author-overridable value, no `allow=` attribute permitted at all. Fixture: [`23-iframe`](../packages/contract/fixtures/23-iframe); unit tests: `packages/core/test/markdown-constructs.test.ts`. The block renders inside an anchored wrapper `<div>` (SPEC A34), so the fixture carries it. The background-video/-iframe variant reuses this policy (SPEC A37, [issue #187](https://github.com/EmilHvitfeldt/emil.js/issues/187)).

## Lists

- **Unordered / ordered lists, nesting, loose vs. tight** — Core. _Quarto MD basics._
- **Ordered list custom start number** — Core. _Quarto MD basics._ CommonMark native.
- **Task lists (`- [ ]` / `- [x]`)** — Done. _Quarto MD basics._ `markdown-it-task-lists` (`packages/core/src/render.ts`), default options (checkboxes always `disabled`, no `<label>` wrapper — this is static content, not an interactive control, SPEC A17); `input` added to the sanitizer's `allowedTags`/`allowedAttributes`. Fixture: [`16-task-lists`](../packages/contract/fixtures/16-task-lists); unit tests: `packages/core/test/markdown-constructs.test.ts`.
- **Definition lists** — Done. _Quarto MD basics._ `markdown-it-deflist` (`packages/core/src/render.ts`); `dl`/`dt`/`dd` added to the sanitizer's `allowedTags`. Fixture: [`17-definition-lists`](../packages/contract/fixtures/17-definition-lists); unit tests: `packages/core/test/markdown-constructs.test.ts`.

Incremental lists (`.incremental`) are supported as sugar over steps (SPEC A8, [issue #185](https://github.com/EmilHvitfeldt/emil.js/issues/185)): on a list, or on a fenced div around a list or plain paragraphs. A global `incremental: true` is not.

**Decided (issue #186): no `. . .` pause syntax.** Quarto's reveal.js format also supports a `. . .` (three spaced dots) line as pause/fragment-break sugar, distinct from `.step` (SPEC A8; the earlier `.fragment` spelling was renamed). emil.js does not add this as authoring sugar; `.step` is the one supported spelling for a step, and this is a documented difference from Quarto rather than a parity gap to close.

## Tables and layout

- **Pipe tables with alignment** — Done. _Quarto MD basics._ `md.enable(['table'])` (`packages/core/src/render.ts`); alignment renders as inline `text-align` styles on `th`/`td`, which needed a sanitizer `allowedStyles` addition (was previously stripped on the untrusted path — a real bug caught while implementing this, not just a missing test). Fixture: [`14-tables`](../packages/contract/fixtures/14-tables); unit tests: `packages/core/test/markdown-constructs.test.ts`.
- **Multiple columns/rows (`.columns`/`.column`, `.rows`/`.row`)** — Done (no core code needed). _Quarto reveal.js, plus a vertical counterpart from the user's own [`quarto-revealjs-rows`](https://github.com/EmilHvitfeldt/quarto-revealjs-rows)._ Confirmed themes-package-only, as predicted: `{.columns}`/`{.rows}` are just nested fenced divs (A14, outer fence needs more colons than its children per Pandoc-style matching), styled with flexbox in `packages/themes/src/vocabulary.css`; either nests inside the other's child for an arbitrary grid. Ratio for unequal splits reuses A13's existing per-block `width` attribute as a `flex-basis`, no new token or contract change. Unlike the reveal.js extension, no JS height patch is needed for `.rows`: `.emiljs-surface` (`packages/core/src/base.css`) is laid out at a fixed pixel basis before the deck-mode scale transform is applied, so `height: 100cqh` resolves reliably. Fixtures: [`28-columns`](../packages/contract/fixtures/28-columns), [`29-rows`](../packages/contract/fixtures/29-rows), [`30-columns-in-row`](../packages/contract/fixtures/30-columns-in-row). Closes [issue #79](https://github.com/EmilHvitfeldt/emil.js/issues/79) (slide-level pane/column primitive).
- **Tabsets (`.panel-tabset`)** — Done (issue #391, SPEC A40). _Quarto reveal.js._ Quarto's own `::: {.panel-tabset}` syntax: core wraps each heading and its content in a generated `div.emiljs-tabpanel` (static, stacked headed sections), and `@emiljs/runtime` builds the ARIA tablist, panel switching and arrow-key navigation, with every panel shown in print. Not done: Quarto's `group=` tab syncing. Fixture: [`49-panel-tabset`](../packages/contract/fixtures/49-panel-tabset).
- **Asides (`.aside`)** — Done (no core code needed). _Quarto reveal.js._ Confirmed: `::: {.aside}` is just a fenced div (A14) with an arbitrary class, the same already-contracted mechanism as fixture `12-fenced-div`; styling it is a themes-package concern. Fixture: [`19-aside`](../packages/contract/fixtures/19-aside), added to make the specific Quarto class name explicit/greppable even though it exercises no new mechanism.
- **Callouts (note/tip/warning/caution/important)** — Done (no core code needed). _Quarto MD basics._ Confirmed: `::: {.callout-note}` is the same fenced-div mechanism as asides; no plugin needed, styling/iconography is a themes-package concern, now bundled in `vocabulary.css` (issue #266, SPEC A39: type colors, icons, `title`/`collapse`/`appearance`/`icon`, and the `callout-appearance`/`callout-icon` document keys). Fixture: [`20-callout`](../packages/contract/fixtures/20-callout).
- **Content overflow (`.smaller`, `.scrollable`)** — Dropped (issue #267). _Quarto reveal.js._ `.smaller` was never implemented as a class; shrinking an overflowing slide is a per-slide `style: { font-size }` override (or `emiljs build --check` plus the `tighten-overflow` skill), so the `21-content-overflow` fixture and its demo slides were removed.
- **Line blocks (`|` preserved spacing)** — Needs plugin. _Quarto MD basics._ Rare construct, low priority.

## Code

- **Fenced code blocks (no highlighting)** — Core. _Quarto MD basics, reveal.js, Slidev._ Round-trips today; verify the language info-string is preserved as a class for a later highlighter to key off.
- **Syntax highlighting** — Hook shipped; Shiki wired into the CLI as the built-in `shiki` extension (`@emiljs/ext-shiki`, issue #23). _Quarto reveal.js, reveal.js, Slidev._ `setMarkdownHooks({ highlightCode })` (SPEC A20, `packages/core/src/render.ts`) is implemented, tested (`packages/core/test/markdown-hooks.test.ts`), and wired into markdown-it's native `options.highlight`. Deliberately renderer-agnostic — no highlighter is bundled or chosen; that choice is tracked separately as [issue #23](https://github.com/EmilHvitfeldt/emil.js/issues/23) (which already leans Shiki, explicitly not locked in).
- **Code line-number highlighting (`code-line-numbers`)** — Needs hook + highlighter. _Quarto reveal.js._ Depends on issue #23's highlighter choice (most highlighters emit per-line wrapper elements needed for this).
- **Code filenames / captions** — Needs mapping. _Quarto MD basics._ Likely an attribute on the fence info-string, independent of highlighting.
- **Scrollable code blocks** — Needs mapping. _Quarto reveal.js._ Themes/CSS concern once the block shape is settled.
- **Executable code output (Python/R results)** — Open (non-Quarto engine). _Quarto reveal.js._ This is Quarto's own compute engine (knitr/Jupyter) executing before emil.js ever sees the Markdown; emil.js's job is only to correctly render whatever static Markdown/HTML Quarto hands it, not to execute code. Track as "no action needed in core," confirm in the Quarto integration package instead.

## Math and diagrams

- **Inline math (`$...$`) and display math (`$$...$$`)** — Supported. _Quarto MD basics, reveal.js, Slidev._ Core detects the delimiters with Pandoc's rules and calls the `renderMath` hook (SPEC A36, issues #191, #388); `@emiljs/ext-katex` (KaTeX, MathML-only output) is registered by every tool, so a deck renders identically through `emiljs build`, the editor and Quarto. The output passes the sanitizer (SPEC A35, issue #190).
- **MathML (`<math>`, inline or in a `{=html}` fence)** — Supported, hand-written. A conservative MathML subset passes the sanitizer (SPEC A35).
- **Custom TeX macros** — Needs a deck setting. _Quarto MD basics._ `createMathRenderer` takes `macros`, but no frontmatter key feeds it yet.
- **Mermaid diagrams** — Needs hook. _Quarto MD basics, Slidev._ Fenced-code-with-language-tag pattern, same shape as highlighting hook; renders to inline `svg` — sanitizer needs an `svg`-safe allow-list, a bigger surface than the current tag list.
- **Graphviz diagrams** — Needs hook. _Quarto MD basics._ Same shape as Mermaid.

## Divs, spans, attributes (mostly already covered)

- **Fenced divs with classes/attrs** — Core sugar (done). _Quarto MD basics._ SPEC.md A14, already tested structurally; needs content-type-specific fixtures layered on top (tables/lists/etc. _inside_ a fenced div).
- **Inline spans with attributes** — Core sugar (done). _Quarto MD basics._ `markdown-it-attrs` handles this; confirm span-level (not just block-level) coverage has a test.
- **Block-level `{...}` attributes** — Core sugar (done). _Quarto MD basics, SPEC A13._ Already tested (position sugar, step shorthand).

## Presentation mechanics (mostly already covered)

- **Speaker notes (`.notes` / `Notes:`)** — Done for authoring and the contract (SPEC A42, `::: notes`); presenter view and editor pane still open. _Quarto reveal.js, reveal.js._ Already tracked as [issue #77](https://github.com/EmilHvitfeldt/emil.js/issues/77) (contract-level: authoring surface, DOM shape, print) and [issue #142](https://github.com/EmilHvitfeldt/emil.js/issues/142) (editor UI, depends on #77).
- **Backgrounds: color/gradient/image** — Core sugar (done). _Quarto reveal.js, reveal.js._ SPEC A3.
- **Backgrounds: video** — Done (SPEC A37). _Quarto reveal.js, reveal.js._ The per-slide `background-video` key emits a generated `div.emiljs-bg` holding a muted, looping, autoplaying `<video>`. Fixture: [`45-background-video-iframe`](../packages/contract/fixtures/45-background-video-iframe). Issue [#187](https://github.com/EmilHvitfeldt/emil.js/issues/187).
- **Backgrounds: iframe** — Done (SPEC A37). _Quarto reveal.js, reveal.js._ The per-slide `background-iframe` key emits the same layer holding a non-interactive `<iframe>` on A21's policy (`https` only, forced `sandbox`, no `allow=`). Issue [#187](https://github.com/EmilHvitfeldt/emil.js/issues/187).
- **Title-slide-specific background** — Needs mapping. _Quarto reveal.js._ Tracked as [issue #188](https://github.com/EmilHvitfeldt/emil.js/issues/188).
- **Footer / logo** — Done (non-Quarto-core, doc-level). _Quarto reveal.js._ Footer shipped via [issue #78](https://github.com/EmilHvitfeldt/emil.js/issues/78) (SPEC A24); logo, split out since #78 didn't cover it, shipped via [issue #189](https://github.com/EmilHvitfeldt/emil.js/issues/189) (SPEC A30). Editor-app authoring UI for the logo is a separate follow-up, [issue #324](https://github.com/EmilHvitfeldt/emil.js/issues/324).
- **Built-in themes (11 reveal themes)** — Out of scope for this doc. _Quarto reveal.js._ Tracked by `@emiljs/themes`, not a content-type/markdown question.

## Kitchen-sink reference deck

`examples/reference-deck/deck-content-types.md` exercises every "Done" construct above (groups 1-5) in one deck, real-browser-tested via `examples/reference-deck/e2e/content-types.spec.ts` and published to the docs site via `docs/scripts/build-example-decks.mjs` (`examples/decks/content-types/`). Complements `deck.md`, which covers core contract mechanisms (steps, backgrounds, style tokens, variants) rather than content constructs.
