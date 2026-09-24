# Content-type matrix (Quarto-parity scope)

Companion to `implementation/ROADMAP.md` / `STATUS.md` and a working doc for the content-type test-coverage plan. Scope decision: emil.js is planning to work closely with Quarto, so everything Quarto's reveal.js format (`quarto.org/docs/presentations/revealjs`) and Markdown basics (`quarto.org/docs/authoring/markdown-basics`) support is in scope and should eventually be tested (`packages/contract/fixtures`, `packages/core/test`) and documented as supported. This doc tracks what each construct needs and in what order, not whether it's wanted.

Engine facts as of this writing (`packages/core/src/render.ts`): `new MarkdownIt('commonmark', { html: true })` plus `markdown-it-attrs` and `markdown-it-container` only. **Important correction to an earlier assumption:** the `'commonmark'` preset disables GFM extensions — pipe tables, `~~strikethrough~~`, and `- [ ]` task-list checkboxes are currently **not parsed at all** (verified: a pipe table renders as a literal paragraph, task-list brackets render as literal text inside a plain `<li>`). These are not "already works, just untested" — they need either switching off `commonmark` for the specific GFM rules or adding plugins, same bucket as deflist/emoji. `sanitize-html`'s `allowedTags` (`render.ts:77-110`) additionally omits `figure`/`figcaption` (issue #83, called out in-code as open), `video`, `iframe`, `audio`, `dl`/`dt`/`dd`, `sup`/`sub`.

Status legend:

- **Core** — works today, only needs a test.
- **Core sugar (done)** — emil.js-specific, already implemented (existing SPEC.md A-series), only needs a test.
- **Needs enable** — a markdown-it built-in rule the `commonmark` preset turned off; turning it back on is a one-line options change.
- **Needs plugin** — no built-in rule exists; requires a markdown-it plugin dependency.
- **Needs mapping** — no new dependency, just confirm existing sugar (fenced divs, attrs) already covers it and write the fixture.
- **Needs hook** — requires a new emitter extension point plus an external renderer (KaTeX, a highlighter, Mermaid); bigger than a plugin, per `implementation/packages/core.md`'s "math/highlighting are emitter hooks" note.
- **Needs sanitizer** — the construct's output tag(s) aren't in `allowedTags` yet, regardless of how the HTML is produced.
- **Open (non-Quarto)** — not covered by Quarto's reveal.js docs, so still a genuine yes/no call, not a scheduled item.

## Text-level constructs

- **Headings h1-h6** — Core. _Quarto MD basics, reveal.js, Slidev._ Plain content headings; emil.js splits slides on `***` (`packages/core/src/preparse.ts`), not on heading level like Quarto/reveal.js, so headings inside a slide are just content here, not a boundary.
- **Emphasis / strong / inline code** — Core. _Quarto MD basics._
- **Strikethrough (`~~x~~`)** — Needs enable. _Quarto MD basics._ `commonmark` preset disables it; `sanitize-html` already allows `del`.
- **Superscript / subscript (`^x^` / `~x~`)** — Needs plugin. _Quarto MD basics._ `markdown-it-sup` / `markdown-it-sub`; sanitizer needs `sup`/`sub` added.
- **Small caps / underline / highlight spans** — Needs plugin. _Quarto MD basics._ Pandoc-style bracketed spans (`[text]{.smallcaps}`); check overlap with `markdown-it-attrs`' span syntax before adding a new plugin.
- **Hard/soft line breaks** — Core. _Quarto MD basics._ markdown-it default `breaks: false` matches CommonMark hard-break-via-backslash; confirm current option value in a test rather than assume.
- **Smart en/em dashes, typographer quotes** — Needs enable. _Quarto MD basics._ markdown-it's `typographer` option, currently off (only `'commonmark', { html: true }` passed).
- **Raw HTML passthrough** — Core, needs sanitizer follow-through. _Quarto MD basics (raw blocks)._ `html: true` is set; passthrough is gated per-element by `allowedTags`/`allowedAttributes`, tracked per-tag below.

## Links, images, media

- **Links (inline, relative, anchor)** — Core. _Quarto MD basics._
- **Images with alt text** — Core. _Quarto MD basics, reveal.js._
- **Image captions (`figure`/`figcaption`)** — Needs sanitizer. _Quarto MD basics._ Issue #83, already flagged in-code as open and out of scope.
- **Video embeds (file or shortcode)** — Needs sanitizer + design call. _Quarto reveal.js, reveal.js._ Needs `video`/`source` in `allowedTags`; Quarto's shortcode (`{{< video >}}`) is a Pandoc-level feature — decide whether emil.js mirrors the shortcode or just supports a raw `<video>` HTML block.
- **IFrame embeds / iframe backgrounds** — Needs sanitizer + design call. _Quarto reveal.js, reveal.js._ `iframe` is a bigger sanitizer risk (arbitrary URL embed); needs an explicit allow-list policy decision, not just adding the tag.

## Lists

- **Unordered / ordered lists, nesting, loose vs. tight** — Core. _Quarto MD basics._
- **Ordered list custom start number** — Core. _Quarto MD basics._ CommonMark native.
- **Task lists (`- [ ]` / `- [x]`)** — Needs plugin. _Quarto MD basics._ `markdown-it-task-lists`; sanitizer needs `input[type=checkbox][disabled]` allowed.
- **Definition lists** — Needs plugin. _Quarto MD basics._ `markdown-it-deflist`; sanitizer needs `dl`/`dt`/`dd`.

Incremental lists (`.incremental`) are deferred, out of this doc's scope for now — fragment/stepping work isn't being picked up currently. Tracked as [issue #185](https://github.com/EmilHvitfeldt/emil.js/issues/185).

## Tables and layout

- **Pipe tables with alignment** — Needs enable. _Quarto MD basics._ `commonmark` preset disables the `table` rule; sanitizer already allows table/thead/tbody/tr/th/td.
- **Multiple columns (`.columns`/`.column`)** — Needs mapping. _Quarto reveal.js._ Likely just a `{.columns}` fenced-div (A14) plus theme CSS grid; check whether this is purely a themes-package concern, not core. Already tracked as [issue #79](https://github.com/EmilHvitfeldt/emil.js/issues/79) (slide-level pane/column primitive).
- **Tabsets (`.panel-tabset`)** — Needs plugin + runtime. _Quarto reveal.js._ Needs both a markup convention and JS tab-switching behavior (deck-mode/runtime), not just static markdown.
- **Asides (`.aside`)** — Needs mapping. _Quarto reveal.js._ Plausibly just a `{.aside}` class on a fenced div/block, no new plugin.
- **Callouts (note/tip/warning/caution/important)** — Needs plugin or convention. _Quarto MD basics._ Quarto implements these as a Pandoc extension (`::: {.callout-note}`); emil.js already has fenced divs (A14), so this may reduce to "callouts are just a themed class on A14" — confirm before adding a plugin.
- **Content overflow (`.smaller`, `.scrollable`)** — Needs mapping. _Quarto reveal.js._ Class-only, themes-package concern.
- **Line blocks (`|` preserved spacing)** — Needs plugin. _Quarto MD basics._ Rare construct, low priority.

## Code

- **Fenced code blocks (no highlighting)** — Core. _Quarto MD basics, reveal.js, Slidev._ Round-trips today; verify the language info-string is preserved as a class for a later highlighter to key off.
- **Syntax highlighting** — Needs hook. _Quarto reveal.js, reveal.js, Slidev._ `implementation/packages/core.md`: explicitly an emitter hook, not yet built; needs a hook-shape decision before a highlighter (highlight.js/Shiki) is wired in.
- **Code line-number highlighting (`code-line-numbers`)** — Needs hook. _Quarto reveal.js._ Depends on the highlighting hook existing first.
- **Code filenames / captions** — Needs mapping. _Quarto MD basics._ Likely an attribute on the fence info-string, independent of highlighting.
- **Scrollable code blocks** — Needs mapping. _Quarto reveal.js._ Themes/CSS concern once the block shape is settled.
- **Executable code output (Python/R results)** — Open (non-Quarto engine). _Quarto reveal.js._ This is Quarto's own compute engine (knitr/Jupyter) executing before emil.js ever sees the Markdown; emil.js's job is only to correctly render whatever static Markdown/HTML Quarto hands it, not to execute code. Track as "no action needed in core," confirm in the Quarto integration package instead.

## Math and diagrams

- **Inline math (`$...$`)** — Needs hook. _Quarto MD basics, reveal.js, Slidev._ Same emitter-hook slot as highlighting; needs a delimiter-parsing plugin (`markdown-it-texmath` or similar) feeding into it.
- **Display math (`$$...$$`)** — Needs hook. _Quarto MD basics._ As above.
- **Custom TeX macros** — Needs hook. _Quarto MD basics._ Depends on the math hook/renderer chosen (KaTeX macro support).
- **Mermaid diagrams** — Needs hook. _Quarto MD basics, Slidev._ Fenced-code-with-language-tag pattern, same shape as highlighting hook; renders to inline `svg` — sanitizer needs an `svg`-safe allow-list, a bigger surface than the current tag list.
- **Graphviz diagrams** — Needs hook. _Quarto MD basics._ Same shape as Mermaid.

## Divs, spans, attributes (mostly already covered)

- **Fenced divs with classes/attrs** — Core sugar (done). _Quarto MD basics._ SPEC.md A14, already tested structurally; needs content-type-specific fixtures layered on top (tables/lists/etc. _inside_ a fenced div).
- **Inline spans with attributes** — Core sugar (done). _Quarto MD basics._ `markdown-it-attrs` handles this; confirm span-level (not just block-level) coverage has a test.
- **Block-level `{...}` attributes** — Core sugar (done). _Quarto MD basics, SPEC A13._ Already tested (position sugar, fragment shorthand).

## Presentation mechanics (mostly already covered)

- **Speaker notes (`.notes` / `Notes:`)** — Needs mapping. _Quarto reveal.js, reveal.js._ Already tracked as [issue #77](https://github.com/EmilHvitfeldt/emil.js/issues/77) (contract-level: authoring surface, DOM shape, print) and [issue #142](https://github.com/EmilHvitfeldt/emil.js/issues/142) (editor UI, depends on #77).
- **Backgrounds: color/gradient/image** — Core sugar (done). _Quarto reveal.js, reveal.js._ SPEC A3.
- **Backgrounds: video** — Needs sanitizer + design call. _Quarto reveal.js, reveal.js._ Tracked as [issue #187](https://github.com/EmilHvitfeldt/emil.js/issues/187) (video and iframe as slide backgrounds).
- **Backgrounds: iframe** — Needs sanitizer + design call. _Quarto reveal.js, reveal.js._ Tracked as [issue #187](https://github.com/EmilHvitfeldt/emil.js/issues/187) (video and iframe as slide backgrounds).
- **Title-slide-specific background** — Needs mapping. _Quarto reveal.js._ Tracked as [issue #188](https://github.com/EmilHvitfeldt/emil.js/issues/188).
- **Footer / logo** — Open (non-Quarto-core, doc-level). _Quarto reveal.js._ Footer tracked as [issue #78](https://github.com/EmilHvitfeldt/emil.js/issues/78); logo split out as [issue #189](https://github.com/EmilHvitfeldt/emil.js/issues/189) since #78 doesn't cover it.
- **Built-in themes (11 reveal themes)** — Out of scope for this doc. _Quarto reveal.js._ Tracked by `@emiljs/themes`, not a content-type/markdown question.
