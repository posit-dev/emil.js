# The emil.js contract (v0)

This is the normative specification of the HTML an `emil.js` deck **is**, in all three render modes. It is the product: standalone, Quarto, and framework renderers are peers that each target this contract, not layers stacked on one another (DESIGN §5.1). Any renderer that emits DOM matching every assertion below, for the shared conformance fixtures, is conformant.

The contract is versioned independently of any renderer (see `README.md`). This document is v0 and pairs with `@emiljs/contract@0.1.0`.

Conventions: each rule is a numbered assertion (**A1**, **A2**, …) with a rationale citing a `DESIGN-emil-js.md` section. Assertions marked **(negative)** state what must **not** appear; conformance includes checking these. "The container" is the single `.emiljs` element; "a slide" is a `section.slide` element.

## Reference skeleton

```html
<div class="emiljs" data-mode="scroll" lang="en" dir="ltr">
  <div class="emiljs-live" aria-live="polite" aria-atomic="true"></div>
  <section
    class="slide"
    id="s1"
    aria-roledescription="slide"
    aria-label="Slide 1 of 3"
  >
    <h1>Hello</h1>
  </section>
  <section
    class="slide"
    id="s2"
    data-variant="inverse"
    aria-roledescription="slide"
    aria-label="Slide 2 of 3"
  >
    <h2>Second</h2>
    <p>Body.</p>
  </section>
</div>
```

The skeleton is illustrative; the assertions below are normative where they differ from any incidental detail here.

## A. Container and structure

**A1 — One container, slides as direct children.** A deck is exactly one element with class `emiljs`. Its children are the deck-level live region (A7) followed by `section.slide` elements, and nothing else. There are no intermediate wrapper elements between the container and the slides (contrast reveal's `.reveal > .slides`). *Rationale: minimal DOM, no wrapper soup (DESIGN §5.4, §3).*

**A2 — Container attributes.** The container carries:
- `data-mode`, one of `scroll` | `deck` | `print` (A10);
- `lang`, a BCP-47 language tag (default `en`);
- `dir`, one of `ltr` | `rtl` (default `ltr`);
- `tabindex="0"`, so the static scroll baseline is keyboard-operable (a scrollable region must be focusable) and the deck root is a focus target for later keyboard nav. Present in every mode so the DOM stays identical across modes (A10).
- an optional `writing-mode` declaration in the container's inline `style` (A23), when the document sets one.

*Rationale: one DOM serves all modes (DESIGN §5.2); language, direction, and keyboard operability are in the static contract, not added by JS (DESIGN §1).*

**A3 — Slide backgrounds paint on the slide element.** A per-slide `background` frontmatter value is applied to the `section.slide` element itself as the CSS custom property `--slide-bg` in the slide's `style` attribute (e.g. `style="--slide-bg: url(cover.jpg)"`), so the baseline CSS paints it on the slide's `background-image` (not the `background` shorthand, issue #76) and it is clipped to the slide box. The value is a verbatim CSS `<image>` (a `url(...)` or a gradient) — not a plain color: `background-image` cannot hold one, and a flat per-slide backdrop color already has a non-destructive path through `style: { bg }` (A11), which only touches `--emiljs-bg`. Using only `background-image` for `--slide-bg`, rather than the shorthand, means a per-slide background never resets `background-color`/`-position`/`-size`/`-repeat` to their initial values — whatever the theme established for those keeps applying underneath/around the swapped-in image. There is **no** separate background layer element. Inline `style` is permitted only for **data-carrying custom properties**: the `--slide-bg` here and the `--emiljs-*` token overrides in A11. It never carries class/variant styling (contrast A5). *Rationale: the slide canvas is the single coordinate system and hard bounding box; reveal's window-scaled background is the anti-pattern being corrected (DESIGN §5.2); a per-slide override should replace only what it's actually authored to replace, not silently discard a theme's other background layers (issue #76).*

**A4 — Author content lives in the slide's content surface, unwrapped.** The author's parsed Markdown content is emitted as the direct children of `div.emiljs-surface`, the one generated (non-authored) element `section.slide` contains (A9 permits exactly this one, parallel to A7's live region) — with no further per-element scaffolding div wrapping the content itself. `.emiljs-surface` carries the slide's fixed-basis layout and is the box `transform: scale`'d to fit the viewport (DESIGN §5.2's Stable Canvas, a non-negotiable no-reflow guarantee); `section.slide` itself is sized directly to that scaled footprint so it occupies exactly that size in normal flow (what makes scroll-mode stacking/centering work with no wrapper *above* the slide). *Rationale: minimal DOM (DESIGN §5.4); the one-level surface is the smallest change that eliminates a real, if rare, wrap-point drift the original `zoom`-based mechanism could produce at specific fractional scales (issue #231) without violating Stable Canvas.*

## B. Slide identity and configuration

**A5 — `class` and `variant` are plain attributes.** A slide's `class` frontmatter list becomes space-separated CSS class tokens on the `section` (in addition to the required `slide` class). A slide's `variant` is likewise a token list (authored as a string or list, comma/space-separated), emitted as a single space-separated `data-variant` attribute (e.g. `variant: [focus, wide]` → `data-variant="focus wide"`); it is present only when the list is non-empty. Neither emits any inline `style` for the class/variant themselves. The contract itself defines no variant vocabulary: `data-variant` is a styling hook whose meaning the active theme supplies (`[data-variant~="…"]`), and any string an author writes round-trips unchanged regardless of whether a theme recognizes it. `@emiljs/themes` bundles a starter layout-variant set (`title`/`section`/`content`/`statement`/`two-col`/`media`, Grammar of Slides phase 2) as theme-independent `[data-variant~="…"]` CSS every bundled and custom theme gets for free, the same "mechanism vs. values" split as the bundled `class` vocabulary (`CLASSES`) — this is a themes-layer convention layered on top of A5, not a change to what core itself emits or constrains. *Rationale: styling resolves through the theme cascade as classes / data-attributes, not inline CSS (DESIGN §5.6).*

**A11 — Token overrides emit as `--emiljs-*` custom properties.** Value overrides authored under the `style:` key become `--emiljs-<name>` inline declarations (the cascade substrate, DESIGN §5.6), never CSS rules:
- **Document scope:** the document `style:` map and the `aspect` key emit on the container as `--emiljs-<name>` / `--emiljs-aspect` (e.g. `<div class="emiljs" … style="--emiljs-aspect: 1.3333; --emiljs-accent: #3b82f6">`).
- **Per-slide scope:** a slide's `style:` map emits on the `section` as `--emiljs-<name>`, sharing the one inline `style` attribute with `--slide-bg` (background first).

A YAML key `header-color` maps to `--emiljs-header-color`; the theme, not the contract, gives the property meaning. Element-scoped keys use the same hyphenated form (`h2-color` → `--emiljs-h2-color`), so authoring stays a flat map while the theme's `var()` fallback chains resolve the specific-over-general grain. `class`/`variant` still emit **no** inline style (A5); only these data-carrying custom properties do (A3). *Rationale: token cascade over CSS custom properties, one authored vocabulary, no raw CSS (DESIGN §5.6).*

**A6 — Stable per-slide id.** Every slide has an `id`. The v0 scheme is positional: `s{n}` where `n` is the 1-based slide index (`s1`, `s2`, …). Ids are stable anchors for `:target` deep linking, editor write-back, and AI edits. Block-level content anchors (A12) provide a coarser, positional per-element id; a block-level analog remains reserved for a later version. *Rationale: deep linking (DESIGN §5.2); write-back and AI depend on id stability (DESIGN §5.8, §5.11).*

**A12 — Block-level content anchors.** Each top-level block-level element directly inside a slide's content (A4) carries a `data-emiljs-anchor` attribute: a positional id scoped to the slide (`b0`, `b1`, …, in source order). Like A6's `s{n}`, the anchor is stable only as long as the block's position in the slide's block sequence doesn't change; it exists so a renderer or editor can map a rendered element back to its source node for write-back, and is not part of any author-facing vocabulary (nothing is authored to produce it). *Rationale: direct-manipulation write-back needs a stable target below slide granularity (DESIGN §5.8); reuses A6's positional-id pattern rather than introducing a new identity mechanism.*

**A13 — Authorable per-block position/size.** A block carries its own placement as inline `left`/`top`/`width`/`height` attributes (0-100, percent of the slide canvas), authored via the same `{...}` Markdown attribute syntax as `class`/`id` and the `.fragment` shorthand (A8's authoring-sugar precedent, issue #82 decision 5) — directly on the block, not in a separate frontmatter map. A block with any of these attributes set carries `data-emiljs-positioned="true"` and a `style` attribute with the corresponding axes as `--emiljs-pos-x`/`--emiljs-pos-y`/`--emiljs-pos-w`/`--emiljs-pos-h` custom properties (`left`→`-x`, `top`→`-y`, `width`→`-w`, `height`→`-h`; only the axes the author set are emitted); the bundled vocabulary (`@emiljs/themes`) resolves these into an absolute placement, sized and positioned against the fixed canvas basis (DESIGN §5.2) so it is viewport-independent. Positioning is entirely opt-in per block: a block with none of these attributes is unaffected and keeps normal in-flow layout, and each axis is independently optional — an omitted axis keeps that axis's normal in-flow value. *Rationale: direct-manipulation drag/resize (Stage 7 M7.b) needs an authorable, source-round-tripping coordinate model to write to, in the same canvas-unit space the fixed bounding box already establishes (DESIGN §5.2, §5.8); colocating it on the block itself (rather than a positional-anchor-keyed frontmatter map) keeps the authoring surface reorder-safe and reuses the one write-back mechanism (inline attributes) direct manipulation already needs for every other per-block edit.*

**A14 — Fenced-div wrapper (issue #117).** `::: {.panes}` … `:::` (three or more colons; a longer opening fence needs a matching-or-longer closing fence, Pandoc-style, so fences nest) wraps a run of Markdown blocks in a `<div>`, emitted as a normal top-level block: it carries a `data-emiljs-anchor` (A12) like any other top-level block, and takes the same `{.class #id}` attribute syntax (A13's cross-reference, issue #82) any other element already gets, including the `left`/`top`/`width`/`height` position sugar (A13) and the `.fragment` shorthand (A8) — a fenced div is not a separate, more restricted authoring surface. Content nested inside the fence (not itself top-level in the slide) is not anchored, the same rule A12 already applies to list items and blockquote children. *Rationale: raw `<div>...</div>` around block-level Markdown content is fragile under CommonMark's HTML-block parsing rules (surrounding blank lines/indentation can stop the wrapped content from being parsed as Markdown); this is authoring ergonomics on top of DESIGN §5.7's raw-HTML escape hatch, not a new injection mechanism (DESIGN §5.7).*

**A25 — Placeholder blocks (issue #274).** A block carries unfilled-scaffolding status via the `placeholder` key on the same `{...}` Markdown attribute syntax as `class`/`id`, A13's position attributes, and the `.fragment` shorthand (A8's authoring-sugar precedent): `## {placeholder="Click to add a title"}` marks a heading block as a placeholder whose prompt text is "Click to add a title". The attribute's value is the prompt string shown as placeholder chrome; it is never emitted as the block's literal text content. A block with the `placeholder` attribute set **and no other literal content** carries `data-emiljs-placeholder="true"` and `data-emiljs-placeholder-text="{value}"`, with the raw `placeholder` attribute stripped from the output (the same substitution A13 already does for `left`/`top`/`width`/`height`). A block with the `placeholder` attribute set **and non-empty literal content** is contradictory authoring: the attribute is dropped silently and the block renders its literal content normally, carrying neither `data-emiljs-placeholder` nor `data-emiljs-placeholder-text` — content always wins over an authored prompt that was never cleared. Placeholder status is a presentation/tooling concern, not an accessibility-tree change: the contract mandates no `aria-placeholder`-equivalent attribute, and export renders a placeholder block exactly like any other block with the given (empty) content — whether to warn about unfilled placeholders is a build-tool concern (`@emiljs/cli`), not a contract-level requirement. *Rationale: a layout skeleton (#271) needs a way to mark its inserted blocks as unfilled scaffolding distinct from ordinary authored content, for editor chrome (grayed prompt, auto-select-all) and outline-pane awareness (#263); reusing A13's attribute-syntax precedent keeps this one mechanism rather than a parallel one, and keeping it presentation-only avoids the contract taking a position on export semantics that issue #274 deliberately scoped as a build-time warning, not an export-time change (DESIGN §5.6, §5.8).*

**A26 — Image placeholder blocks (issue #271).** An image block (a paragraph whose sole content is a Markdown image, `![alt](src)`) carries unfilled-picture-slot status via the same `placeholder` key as A25, written on the image's own `{...}` attribute span: `![Click to add a picture](){placeholder="Click to add a picture"}` marks the paragraph wrapping that image as a placeholder whose prompt text is "Click to add a picture". A block with the `placeholder` attribute set **and an empty `src`** (`![...]()`) carries `data-emiljs-placeholder="true"` and `data-emiljs-placeholder-text="{value}"` on the wrapping block, with the raw `placeholder` attribute stripped — the same substitution A25 performs for text blocks; the image's `alt` text is unaffected and continues to round-trip normally, independent of placeholder status. A block with the `placeholder` attribute set **and a non-empty `src`** is contradictory authoring: the attribute is dropped silently and the image renders normally, carrying neither `data-emiljs-placeholder` nor `data-emiljs-placeholder-text` (content — here, a real image — always wins, matching A25's text rule exactly). The contract does not supply a default image for an unfilled placeholder (a presentation/tooling concern, deliberately left to issue #270); an empty-`src` placeholder image block renders with no `src` attribute at all, the same as any other author-supplied empty-src image would. *Rationale: a "Title with Picture"/"Two Content"/"Comparison" layout skeleton (#271) needs its picture region to be distinguishable as unfilled scaffolding the same way A25 already distinguishes an unfilled text region, without the contract taking on image-sourcing semantics that belong to the theme-asset work in #270 (DESIGN §5.6, §5.8).*

**A27 — Layout-skeleton decks (issue #271; baseline layering, issue #279).** A theme package may ship a sibling Markdown file (conventionally `<theme-name>.template.md`, resolved relative to the theme's CSS entry) that is an ordinary multi-slide deck under every existing parsing/emission rule in this contract — no new file format. `@emiljs/themes`'s theme-agnostic `shared.template.md` is always the baseline layer, so a theme with no `<theme-name>.template.md` of its own (every third-party theme that hasn't authored skeletons, and any that has) is never left with an empty picker: its own skeletons, when it has any, are layered on top of the baseline by `layout-name` — a same-named skeleton replaces the baseline one in place (same position in the merged list), and the baseline's remaining skeletons stand for everything the theme doesn't redefine (`@emiljs/core`'s `mergeLayoutSkeletons`). A theme never needs to author the full reference set, only what it wants to customize. Each slide in that deck is one named layout skeleton; the name is carried in a new per-slide frontmatter key, `layout-name` (a plain string, e.g. `layout-name: "Two Content"`), which has no rendering effect of its own (it is inert at the contract level: parsed and round-tripped like any other frontmatter key, but never emitted onto the DOM, read only by tooling that lists skeletons). A layout-skeleton slide is authored like any other slide — a `variant` for chrome (A5), ordinary blocks using A25/A26 `placeholder` attributes for the regions an author is meant to fill in, and the `.columns`/`.column` class vocabulary over A14's fenced-div wrapper for multi-region layouts — so a theme author previews and edits skeletons with the exact same tools (and the exact same rendered output) as any other deck; there is nothing a layout-skeleton deck can express that a hand-authored `deck.md` cannot. A slide with no `layout-name` is ordinary, unexceptional deck content (parses and renders normally); whether a template deck requires every slide to carry one, and whether two slides may share the same name, are tooling-level authoring rules (enforced by `@emiljs/cli`/`@emiljs/themes`, not this contract), not constraints this assertion imposes. *Rationale: reusing deck/slide parsing instead of inventing a second format means a theme author previews and edits skeletons with the exact same tools as any other deck, and a picker UI's job reduces to "parse a deck, read each slide's `layout-name` and its blocks" rather than a bespoke template DSL (#271's own framing).*


## C. Accessibility

**A7 — Each slide is a labeled region; the deck has a live region.**
- Every `section.slide` carries `aria-roledescription="slide"` and `aria-label="Slide N of M"` (1-based N, total M).
- The container's first child is a visually-hidden live region: `div.emiljs-live` with `aria-live="polite"` and `aria-atomic="true"`, present in the **static** DOM (empty by default; the runtime writes nav announcements into it later).

*Rationale: the static artifact is a11y-complete; ARIA is in the contract, not added by JS (DESIGN §5.2, §1).*

## D. Fragments

**A8 — Fragments are visible by default and marked, not wrapped.** A fragment (a stepped-reveal element) carries a `data-fragment` attribute (and, when ordered, `data-fragment-index="{k}"`) on the author's own element. It is **not** placed inside a wrapper element. Nothing in the contract hides a fragment: it is fully visible in the static DOM and is only stepped in JS `deck` mode. *Rationale: nothing vanishes from print/export; enhancement is non-load-bearing (DESIGN §5.2).*

The Markdown **authoring** sugar that produces `data-fragment` is a `@emiljs/core` concern decided in Stage 0 Phase C; the contract constrains only the emitted DOM shape. Fixtures therefore mark fragments with raw HTML (which the trusted emitter passes through) so the contract can be pinned before the sugar exists.

## E. Render modes

**A10 — One DOM, three readings via `data-mode`.** The same element tree serves all three modes; the mode is a single attribute on the container, never a build-time fork.
- `scroll` (default, static baseline): every slide is present and laid out as a scroll-snap sequence.
- `deck`: the CSS shows one slide at a time; stepping between slides is the runtime's job (out of scope for the static contract), but the DOM is identical to `scroll`.
- `print`: every slide is present, one per printed page.

In all three modes the full set of slides and all fragment content are present in the DOM. *Rationale: static-first, three modes off one DOM, no feature silently no-ops in export (DESIGN §5.2).*

**A22 — The first slide carries `data-emiljs-current` by default; deck mode's CSS asserts only hiding, never showing.** Every emitted deck marks its first `section.slide` with a bare `data-emiljs-current` attribute, in every render mode (not just `deck`) — the same element tree serves all three modes (A10), so this attribute is part of that one tree, not a `deck`-mode-only addition. `@emiljs/runtime` (and `@emiljs/react`'s deck controller) move this marker to the newly-current slide on navigation, and restore it to the first slide on teardown; nothing else in the contract or the runtime ever removes it without also setting it on exactly one slide. `deck` mode's CSS reduces to a single rule keyed off this marker's *absence* (`.slide:not([data-emiljs-current]) { display: none !important }`); it asserts no display value at all for the shown slide, so a theme's own `display` on it (e.g. a bundled `statement`-variant `display: grid`, `@emiljs/themes`) is never competing with the contract over what shows. *Rationale: "current" needs exactly one definition whether or not a runtime ever loads, so the no-JS static/print reading and the JS-enhanced deck reading agree without a `:first-of-type` fallback that would silently re-introduce the same conflict (issue #75); hiding is core's to guarantee unconditionally, showing is the theme's (DESIGN §5.2, §5.6).*

## F. Prohibitions (negative assertions)

**A9 (negative) — No scaffolding, no framework runtime, no background layer.** A conformant deck must not contain:
- intermediate wrapper elements between the container and the slides, or wrapper elements around individual author content nodes or fragments ("wrapper soup") — except the generated, non-authored elements the contract itself requires: the deck-level live region (A7); inside each slide, `div.emiljs-surface` (A4), the box that carries the slide's fixed-basis layout and geometric scale; and, only when footer/date/slide-number configuration is active for that slide, `div.emiljs-footer` (A24). None of these wrap individual content nodes; all are structural, not scaffolding for a framework or a per-node styling hook;
- a separate full-window or per-slide background *layer* element (backgrounds live on the slide per A3);
- framework runtime attributes baked into the static markup (e.g. `data-reactroot`, `data-v-*`, `data-svelte*`, `ng-*`, `v-*`, `x-data`).

*Rationale: minimal, framework-agnostic DOM (DESIGN §3, §5.4, §5.5).*

## G. Content constructs (Quarto parity)

The following extend CommonMark with constructs Quarto's reveal.js/Markdown-basics docs support, tracked as a Quarto-parity scope decision (`implementation/CONTENT-TYPES.md`).

**A15 — Pipe tables carry column alignment as `text-align`.** A GFM pipe table (`| a | b |` / `|---|---|`) renders as `table > thead > tr > th`, `table > tbody > tr > td`; a column's alignment marker (`:---`, `:---:`, `---:`) emits as an inline `style="text-align:left|center|right"` on that column's `th`/`td` cells. This is markdown-it's own alignment output, not author-authored CSS, so it survives sanitizing via a narrow `text-align` allowlist scoped to `th`/`td` (contrast A13's `--emiljs-pos-*` allowlist, which is scoped by property name rather than by element). *Rationale: Quarto-parity content coverage; alignment is presentational metadata intrinsic to the table syntax, not a styling escape hatch (DESIGN §5.6's token-cascade boundary still applies to everything else).*

**A16 — Strikethrough emits `<del>`, not `<s>`.** `~~text~~` renders as `<del>text</del>`. markdown-it's own default tag for this construct is `<s>`; the contract requires `<del>` instead, since GFM/Pandoc strikethrough is semantically "deleted text" and `<del>` is the matching HTML element (also avoiding a second, near-duplicate entry in the sanitizer's tag allowlist alongside the existing `del`). *Rationale: Quarto-parity content coverage; semantic HTML over markdown-it's implementation default.*

**A17 — Task-list checkboxes are static and disabled.** A list item starting with `[ ]` or `[x]` renders as `<li class="task-list-item"><input class="task-list-item-checkbox" disabled type="checkbox" [checked]> …`, with the enclosing list carrying `class="contains-task-list"`. The checkbox always carries `disabled`: this is read-only slide content, not an interactive control, so there is no authoring path to an enabled checkbox. *Rationale: Quarto-parity content coverage (DESIGN §1's static-first default extends to not fabricating interactivity a static artifact can't back).*

**A18 — Definition lists.** Pandoc-style `Term\n: Definition` renders as `<dl><dt>Term</dt><dd>Definition</dd></dl>`, with one `<dt>` per term and one `<dd>` per definition line, in source order. Only the `<dl>` is a top-level block anchor (A12); its `<dt>`/`<dd>` children are not anchored, the same rule already applied to list items and blockquote children. *Rationale: Quarto-parity content coverage.*

**A19 — Superscript and subscript.** `x^2^` renders as `x<sup>2</sup>`; `x~2~` renders as `x<sub>2</sub>`. *Rationale: Quarto-parity content coverage.*

**A20 — Fenced code highlighting is a pluggable, unbundled hook.** Core ships no highlighter (DESIGN §5.9): a fenced code block's content renders HTML-escaped and unhighlighted by default. `@emiljs/core`'s `setMarkdownHooks({ highlightCode })` is the extension point a consumer registers a highlighter through; core takes no position on which one (issue #23). Hook output is **not** exempt from sanitizing (contrast A14's fenced-div escape-hatch framing) — it passes through the same `allowedTags`/`allowedAttributes` as everything else on the untrusted path, so only already-allowed shapes (`span`/`class`) survive there. A matching `renderMath` hook for `$...$`/`$$...$$` is reserved but not yet wired to any token (issue #191); its sanitize-path interaction is a separate open question (issue #190), since typical math-renderer output relies on inline styles the sanitizer's narrow `allowedStyles` doesn't cover. *Rationale: "minimal core, opt-in everything else" (DESIGN §5.9); math/highlighting live in separate packages without a contract change.*

**A21 — Media embeds are raw HTML, with `iframe` on a stricter sanitize policy than `video`.** `<video>`/`<source>`/`<iframe>` are authored as raw HTML (DESIGN §5.7's escape hatch) — there is no dedicated Markdown syntax for them. On the sanitizing (untrusted) path:
- `video`/`source` keep their author-set attributes (`src`, `controls`, `autoplay`, `loop`, `muted`, `poster` on `video`; `src`, `type` on `source`), same trust level as other allowed tags.
- `iframe`'s `src` is restricted to the `https` scheme (`http:`, `javascript:`, `data:`, etc. are stripped); its `sandbox` attribute is **always** forced to a fixed value (`allow-scripts allow-same-origin allow-popups allow-presentation`), discarding whatever the author supplied — an author cannot loosen or remove the sandbox; and no `allow=` (Permissions-Policy) attribute is permitted at all, since an arbitrary Permissions-Policy string is itself an attack surface with no forced-safe-default equivalent to `sandbox`'s.

*Rationale: `iframe` embeds an arbitrary third-party origin (clickjacking, script execution from that origin) — real risk `video`/`source` don't carry, warranting an asymmetric policy rather than one shared media-tag allowlist (Quarto-parity content coverage; issue #187 tracks the equivalent policy for the background-video/-iframe variant of this).*

**A23 — `writing-mode` is a real CSS property, emitted on inline `style` rather than as a plain attribute (issue #81).** A document's `writing-mode` (one of `horizontal-tb` | `vertical-rl` | `vertical-lr`) emits as a `writing-mode` declaration on the container's `style` attribute (A2), ahead of `--emiljs-aspect` and any `style:` token overrides (A11). A slide's own `writing-mode` — authored directly, or cascaded from the document's `defaults` (mirroring A2's per-slide `lang`/`dir` override) — likewise emits on the slide's `style` attribute, ahead of `--slide-bg` and `style:` tokens (A3, A11), and overrides the inherited container value the same way any inline style beats an inherited one. Unlike `lang`/`dir` (A2), which are HTML attributes with no default CSS effect, `writing-mode` is a real, inherited CSS property: omitting it (rather than defaulting to `horizontal-tb`) is equivalent to the CSS initial value, so an unset deck's DOM is byte-identical to one written before this assertion existed. Because logical properties (`block-size`, `margin-inline`, `border-block-end`, …) already used across `base.css` and themes resolve against the writing mode in effect, no further CSS changes are needed for a `vertical-rl`/`vertical-lr` slide to reflow correctly: a `border-block-end` on a heading becomes a vertical rule on the correct edge for free. *Rationale: vertical East Asian typesetting is a hole in the internationalization story otherwise (two of the ported reference layouts, `vertTx`/`vertTitleAndTx`, are standard PowerPoint layout types, not exotica); reusing the `lang`/`dir` cascade/override shape keeps this consistent with A2 rather than inventing a second per-slide override mechanism (DESIGN §5.6).*

**A24 — Footer, date, and slide number are one generated chrome element, real text, not CSS-generated content (issue #78).** A slide's resolved `footer`/`date`/`slide-number` configuration (per-slide frontmatter, cascaded from document `defaults` the same way as `background`/`style`, issue #78) is not CSS `counter()`-driven content: `deck` mode hides every non-current slide with `display: none` (A22), and most browsers exclude `display: none` elements from counter increments, so a pure-CSS counter would miscount in `deck` mode while counting correctly in `scroll`/`print` — the same N/M this assertion emits is instead computed server-side from the same index/total `slideAriaLabel` already uses (A7), so it is correct and identical across all three modes with no JS dependency. When at least one of the three is active for a slide, that slide's `section.slide` contains one more generated (non-authored) element, `div.emiljs-footer`, as the sibling immediately following `.emiljs-surface` (not nested inside it: footer chrome is real-pixel slide furniture, not `transform: scale`'d authored content, contrast A4). It holds up to three child `<span>`s, in this fixed order, present only when active:
- `span.emiljs-footer-text` — the resolved `footer` string, verbatim.
- `span.emiljs-footer-date` — the resolved `date` string; the literal value `"auto"` resolves once, at render time, to `Intl.DateTimeFormat(lang).format(new Date())` using the slide's resolved `lang`, baked as static text (no live-updating clock, consistent with static-first, DESIGN §1); any other string is shown verbatim.
- `span.emiljs-slide-number` — `"{n} / {m}"` (1-based `n`, total `m`), the same numbers as A7's `aria-label`, so the two can never disagree.

A slide's own `footer: false` opts the whole block out regardless of `date`/`slide-number` (matching how a real deck's title/section slides conventionally drop the whole footer bar, not just its text); `date: false` suppresses only the date, leaving `footer`/`slide-number` alone. A slide with none of the three active emits no `div.emiljs-footer` at all (no empty chrome). Placement, color, and typography of `.emiljs-footer` and its children are the theme's, through new `--emiljs-footer-*` tokens — the same "mechanism vs. values" split as `data-variant` (A5): the contract fixes only the element/class shape and text content, never where it sits. *Rationale: a footer/date/slide-number is real, screen-reader- and print-selectable text, not decoration, so it gets a real DOM node rather than `::before`/`::after` `content:`; the per-slide opt-out (`footer: false`) reuses the existing document-`defaults`-cascade mechanism rather than a parallel one (DESIGN §5.6, §1).*

## Assertion-to-design map

| Assertion | Concern | DESIGN |
|---|---|---|
| A1 | one container, slides as children | §5.4, §3 |
| A2 | container `data-mode`/`lang`/`dir` | §5.2, §1 |
| A3 | backgrounds on the slide element | §5.2 |
| A4 | unwrapped author content | §5.4 |
| A5 | `class`→classes, `variant`→space-separated `data-variant` | §5.6 |
| A11 | `style`/`aspect`→`--emiljs-*` custom properties | §5.6 |
| A6 | stable per-slide id (`s{n}`) | §5.2, §5.8, §5.11 |
| A12 | block-level content anchors (`data-emiljs-anchor`) | §5.8 |
| A13 | authorable per-block position/size (inline `left`/`top`/`width`/`height` attrs → `data-emiljs-positioned` + `--emiljs-pos-*`) | §5.2, §5.8 |
| A14 | fenced-div wrapper (`::: {.panes}` … `:::` → `<div>`) | §5.7 |
| A25 | placeholder blocks (`{placeholder="…"}` → `data-emiljs-placeholder` + `data-emiljs-placeholder-text`) | §5.6, §5.8 |
| A26 | image placeholder blocks (`{placeholder="…"}` on empty-`src` image → `data-emiljs-placeholder` + `-text`) | §5.6, §5.8 |
| A27 | layout-skeleton decks (`layout-name` per-slide frontmatter, theme-sibling `*.template.md`) | §5.6 |
| A7 | slide regions + deck live region | §5.2, §1 |
| A8 | fragments visible + marked, unwrapped | §5.2 |
| A9 | no scaffolding / framework / bg layer (negative) | §3, §5.4, §5.5 |
| A10 | three modes off one DOM | §5.2 |
| A15 | pipe table column alignment (`text-align` on `th`/`td`) | §5.6 |
| A16 | strikethrough emits `<del>` | — |
| A17 | task-list checkboxes, static and disabled | §1 |
| A18 | definition lists (`<dl>`/`<dt>`/`<dd>`) | — |
| A19 | superscript / subscript | — |
| A20 | pluggable, unbundled code-highlighting hook (`setMarkdownHooks`) | §5.9 |
| A21 | media embeds as raw HTML; `iframe`'s stricter sanitize policy | §5.7 |
| A22 | first slide defaults `data-emiljs-current`; deck mode hides, never shows | §5.2, §5.6 |
| A23 | `writing-mode`, document + per-slide override, as inline `style` | §5.6 |
| A24 | footer/date/slide-number chrome (`div.emiljs-footer` + spans) | §5.6, §1 |
