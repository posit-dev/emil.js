# emil.js: Design & Plan

The design plan for `emil.js`, a new HTML-slides library. Grounded in the competitive analysis of reveal.js, Slidev, and Marp in `RESEARCH-existing-slide-libraries.md`. This document states what we are building and why. It is opinionated by design; where a direction is still being explored rather than settled, it says so explicitly.

---

## 1. The wedge: accessible and international by default

All three incumbents are mature and broad. A new entrant does not win by being "reveal.js but again"; it wins by owning something the others structurally cannot or will not. `emil.js` owns **accessibility and i18n/RTL**, which are weak across all three incumbents.

Concretely, none of reveal, Slidev, or Marp:
- respects `prefers-reduced-motion` (transitions and morph animations always fire),
- ships proper ARIA roles + live regions in a way that survives static export (Marp) or is broadly applied (Slidev),
- offers `prefers-color-scheme` / `prefers-contrast` awareness as a default,
- builds keyboard nav on `KeyboardEvent.key` rather than the deprecated, US-centric `keyCode` (reveal),
- does first-class RTL/bidi or a localizable presenter UI.

These are hard to retrofit (which is why the incumbents have not) and increasingly required by procurement and WCAG-driven policy. `emil.js` is accessible and international by default, and can prove it. This is the north star, and every other decision below is made to protect it.

Adjacent directions (a specific ecosystem such as R/Quarto, superior export fidelity, collaboration/live editing, AI-assisted authoring) are treated as later options that compose with the wedge, not competing bets. The Quarto ecosystem angle is developed in section 6.

## 2. Techniques worth considering

Techniques from the three incumbents worth considering (conceptually, not by copying code). These are candidates, not commitments: a menu to draw from as the design firms up, not decisions already made.

From **reveal.js**:
- Fixed logical resolution scaled to fit, with a `disableLayout` escape hatch for CSS-native layouts.
- Controller / dependency-injection architecture: small isolated feature modules, each with a deck back-reference.
- Config overridable via URL query params, enabling shareable parameterized links and static entry into alternate modes (e.g. print).
- View-distance windowing: only load/keep slides and media near the current index; essential for large, media-heavy decks.
- Layout primitives (`.r-stack` overlay, `.r-stretch`, `.r-fit-text`) as authoring conveniences.
- `data-state`-to-event hook: firing a named event per slide so authors can react.
- Auto-Animate FLIP with a pluggable matcher.
- One DOM, multiple render modes (deck / scroll / print), including responsive auto-switch.
- SCSS-to-CSS-var bridge so themes are both compile-time authored and runtime-overridable.
- A first-class imperative API plus an official framework wrapper.

From **Slidev**:
- A pure parser reused across CLI, editor, and formatter.
- Per-slide HMR via virtual modules + async components.
- Automatic click counting (deltas summed reactively) so authors rarely specify reveal totals.
- Feature auto-detection to lazy-load heavy dependencies.
- Dual frontmatter syntax to disambiguate the first separator.
- Named-slot sugar for layouts.
- Preparser hooks for clean pre-parse transforms (slide imports, syntax sugar).
- Compile-time feature flags for dead-code elimination in static builds.
- A Google-Fonts mirror option for regions that block Google.
- `ogImage:'auto'` social-card screenshot at build time.
- A rich reactive global context available inside slides.

From **Marp**:
- Engine / default-converter / tool layering: a clear "pure transform, no styling opinions" boundary.
- Static HTML+CSS output that requires no runtime: portable, printable, embeddable.
- Themes as pure CSS with metadata comments, plus PostCSS specificity management so authors do not fight the cascade.
- Directive ergonomics: global / local / `_`-spot, plus author-constrained size presets.
- Feature keywords hidden in comments so the Markdown stays a valid plain document.
- Bring-your-own-browser export (no bundled Chromium) and an app-window preview (no Electron).
- Pragmatic format reuse (pdf-lib for outlines, LibreOffice for editable PPTX).
- Security-by-default in the converter layer (an HTML allowlist), not the raw engine.
- A `/browser` embed entry with inline / CDN / off script modes.

## 3. Design principles

The commitments that keep the design coherent and protect the wedge:
- Keyboard nav is built on `KeyboardEvent.key`, so it works across layouts and locales.
- Incremental-reveal syntax is explicit and visible; behavior never hinges on invisible markup distinctions.
- No feature silently no-ops in the export/print path. The print story is designed up front and tested, and the static-first output model (section 5) enforces this structurally.
- Write-back-to-source for WYSIWYG editing goes through a dedicated parser: edit the parsed representation and re-serialize, never regex-replace the source. A stable id/anchor scheme is designed in from the start to anchor those edits.
- Framework coupling is deliberate and scoped (section 5): a framework-agnostic core keeps reach and the a11y story under our control.
- Fixed-canvas scaling is pure CSS, avoiding runtime transform math and polyfill dependencies (section 5). "No runtime transform math" means no JavaScript recomputing a scale on resize (reveal's approach) and no polyfills, not a ban on the CSS `transform`/`zoom` properties: the slide is laid out once at a fixed pixel basis and geometrically scaled to fit with a declarative CSS `zoom` whose factor is computed by `calc()` typed arithmetic (`100vw / basis`). This is what actually delivers no-reflow (5.2); scaling `font-size` with container units does not, because glyph hinting reflows text as the box scales.
- **Made to work three ways: alone, with Quarto, and with other frameworks.** The library is designed from the start to serve all three without any being the foundation. **Alone:** hand-authored decks with the vanilla core, no toolchain required (the static-first baseline, 5.2). **With Quarto:** a dedicated output format renders `.qmd` to the same HTML contract (5.7, section 6). **With other frameworks:** a stable, framework-agnostic HTML/markup contract plus an imperative core API lets renderers and wrappers target it, the official React renderer (5.5) being the first, and nothing in the core assuming a particular framework. This is the "one HTML contract, multiple front-ends" model (5.1) stated as a top-level commitment: the contract is the product, and standalone / Quarto / framework front-ends are peers onto it, not layers stacked on each other.
- **The slide is a hard bounding box.** Nothing (content or background) renders beyond the fixed-aspect slide canvas; the canvas is the coordinate system for everything, and the space around it when the window doesn't match the aspect ratio is inert margin. This is a deliberate departure from reveal.js and is developed in 5.2. The user-facing name for the resize behavior this produces is the **Stable Canvas**: resizing the window only zooms the slide uniformly, so text and boxes never reflow or shift, and what the author lays out is exactly what every viewer sees at any size (5.2).
- **The emitted HTML is as minimal as possible.** The markup contract is a thin, semantic DOM (a container, slide elements, and the author's own content) with no wrapper soup, no per-element scaffolding divs, and no framework runtime attributes baked in. Fewer, cleaner elements are easier to style, easier to target with the class/variant vocabulary (5.6), and easier for the Quarto template and converters (5.7, section 7) to emit. Structure the engine needs is carried by CSS and a small amount of JS state rather than by inflating the HTML. One concrete motivation: in reveal.js the DOM scaffolding leaks into the styling contract, so authors sometimes must scope a rule under a `.reveal` (or `.reveal .slides`) ancestor and sometimes must not, and knowing which case they are in is genuinely hard. A minimal, predictable DOM means the selector an author writes is the selector that works, with no scaffolding-dependent qualification to guess at. Minimal markup is a styling and portability decision, developed against the HTML contract in 5.5/5.7.
- Accessibility is designed in from the start, not a later pass. It is the wedge (section 1) and it does not retrofit cleanly.

## 4. Feature floor

Present in all or most of the incumbents; table stakes for a credible slides library:
- Slide splitting and an authoring model.
- Incremental reveals (fragments / clicks).
- Transitions.
- Presenter view with speaker notes and a timer.
- PDF export.
- Code highlighting.
- Math.
- Themes.
- Keyboard and touch navigation.
- Fixed-canvas scaling (our take: the **Stable Canvas**, 5.2).
- A plugin/extension API.
- A lifecycle/event or directive model.

Marp additionally raises the export bar (PPTX, PNG/JPEG, outlines); we match it only where export fidelity is part of the wedge.

## 5. The plan: core design decisions

These are the choices that shape everything downstream. All are settled except the theme model (5.6), which is an active exploration with a stated direction.

Injection of raw CSS/HTML is covered in 5.7.

### 5.1 Build step: yes, an author-side md → html build

There is an author-side build step that transforms Markdown to HTML. The `***`/`---` frontmatter syntax (5.3) already requires a preparser to lift mid-document fences before the Markdown parser runs, so a transform step exists regardless: "no build at all" was never actually on the table. The build is a transform, not a framework bet.

The author-side build is distinct from any viewer-side runtime requirement (there is none; see 5.2). Scope: md → html first, with build-time export (PDF/PNG/PPTX, social cards) and dev-server HMR as later layers on the same pipeline. The parser and emitter are environment-agnostic, so one core backs a Node CLI, an optional browser/CDN entry, and the Quarto format (section 6) as parallel front-ends onto a single HTML contract.

### 5.2 Output: static-first, JS as progressive enhancement

The build emits accessible static HTML in which every slide's content renders and prints as plain HTML+CSS, with no script required to read or print a deck. Interactive navigation between slides is a JavaScript enhancement layered on top, not part of the static artifact: in scroll mode advancing relies on native scrolling, and deck mode shows only the first slide until the runtime mounts. This keeps the accessibility+i18n wedge anchored in the markup itself: the static artifact carries the full readable, printable content and its semantics (roles, labels, reading order), so those cannot rot behind an enhancement, and the Marp anti-pattern of features silently no-op'ing in export/print is designed out. The scope is deliberate: static covers *content and print*, not full keyboard navigation. Making the static artifact itself keyboard-navigable (a `:target`-based path) is a candidate follow-up, not a claim we make today.

**Self-contained single-file output is a first-class build option.** Alongside the normal multi-file emit (HTML plus linked CSS/JS/asset files), the build can produce **one fully self-contained `.html` file** with everything inlined: CSS in `<style>`, any JS enhancement in `<script>`, and assets (images, fonts) embedded as data URIs (or otherwise inlined). The result is a single artifact you can email, drop on a static host, or open with `file://` and have it render identically with no accompanying folder, no CDN, and no server. This is a packaging variant of the same output, not a separate rendering path: because the content and print output are static HTML+CSS and the DOM is minimal (section 5.4), inlining is a bundling step over the exact same HTML contract, so scroll / deck / print modes all still hold and nothing is lost. It composes with the browser embed's inline / CDN / off script modes (section 4): self-contained is the fully-inline end of that spectrum applied to the whole deck. Expected as a CLI flag (e.g. `--self-contained` / a `self-contained: true` deck option), off by default so ordinary builds stay lean and cacheable, with the trade-off being a larger single file (no shared caching of assets across decks). Practical caveats to work through: very large media pushes file size up (an opt-out per asset, or a size threshold above which an asset stays external, is a likely knob), and this is the natural artifact shape for the offline/portable and "hand someone a deck" cases.

A proof of concept confirmed the two historically JS-only features fall out of modern CSS:
- **Fixed-canvas scaling** via a fixed-pixel canvas geometrically scaled to fit with a pure-CSS `zoom` (factor computed by `calc()` typed arithmetic), replacing reveal's JS transform math and Marp's `foreignObject` SVG trick with pure CSS and no polyfill. Content inside the slide still uses container-query units (`cqw`/`cqh`) for stable author units.
- **One DOM, multiple render modes** as **scroll** (static content/print baseline, CSS scroll-snap; keyboard stepping is the runtime) / **deck** (JS enhancement, one slide at a time) / **print** (`@media print`, one slide per page), all sharing one DOM with no build-time fork.

Fragments are fully visible in the static output and only hidden/stepped in JS deck mode, so nothing vanishes from print or export. Keyboard nav (a runtime enhancement) uses `KeyboardEvent.key`. Known follow-ups: static deep linking via `:target`, which would also make the static artifact keyboard-navigable, is a candidate next step, and a fit-text helper / overflow warning for content that exceeds the box.

**Implementation notes (confirmed building Stage 0/1; the normative DOM lives in `implementation/packages/contract/SPEC.md`):**
- *Scale-not-reflow needs a geometric scale, not font scaling.* The instinctive approach, sizing the slide's type in viewport/container units so it grows with the box, does **not** deliver no-reflow: glyph hinting rounds advance widths differently at each font size, so a wrapping paragraph breaks at different points as the box scales (measured ~4-16% wrap drift between a 640px and 1920px slide). No CSS property reliably disables hinting cross-browser (`text-rendering: geometricPrecision` is ignored by Blink and treated as `optimizeLegibility` by Gecko). The only thing that reproduces the exact same layout at a different size is a **geometric scale**. The canvas is therefore laid out once at a fixed pixel basis (`--emiljs-basis`, e.g. `1280px`) and scaled to fit with CSS `zoom: min(100vw / basis, 100dvh / (basis / aspect))`, using `calc()` typed arithmetic (length ÷ length → unitless). `zoom` (not `transform: scale`) was originally chosen because it also occupies its scaled size in normal flow, so scroll-mode stacking and centering work with no wrapper element (keeping the DOM minimal, 5.4). The slide is still a `container-type: size` context, so content *inside* uses `cqw` = 1% of the slide, now perfectly stable because the layout box is a constant `--emiljs-basis` at every viewport size. Softness of text on a scaled layer at fractional zoom (the reveal.js trade-off) is an accepted cosmetic trade-off. **Wrap-point drift is not**: `zoom` still re-hints glyphs at the browser's actual rendered size at each recomputed factor, so it inherits a milder version of the same hinting-rounding hazard as font-size scaling — usually negligible, but at specific fractional zoom values a word can flip to the next line (issue #231), which violates the Stable Canvas guarantee above. Because that guarantee is non-negotiable, `zoom` is being replaced by `transform: scale` (a true post-layout magnification with no hinting recompute) plus an explicit-sized wrapper to restore the normal-flow occupancy `zoom` gave for free. Browser floor: `zoom` with a `calc()` value + typed division needs recent engines (Chrome 140+, Safari 18.2+), consistent with the deck's other modern-CSS requirements (`dvh`, `cqw`, `aspect-ratio`, `container-type`); the `transform: scale` replacement keeps the same floor.
- *Size containment bites the print path.* Because the slide is size-contained, print must give it **definite** dimensions in both axes (it can't derive height from content); the print slide is sized to the `@page` box, which is set to the deck aspect ratio (16:9 = 13.333in×7.5in) so print matches the screen and isn't Letter.
- *The static scroll container must be keyboard-operable.* A scrollable region needs a focus target (axe `scrollable-region-focusable`, WCAG 2.1.1), so the `.emiljs` container carries `tabindex="0"` in every mode (it doubles as the deck-mode focus/keyboard target).
- *Fragments and per-slide backgrounds are DOM markers, not wrappers/layers:* `data-fragment` on the author's element, and a `--slide-bg` custom property on the slide. The runtime is cleanly reversible — `enhance()`/`destroy()` restores the byte-exact static artifact — and its bundle carries no core code (build-time `import type` only).

**Deck-mode structure: one container, a windowed set of slide divs.** In JS deck mode the deck is a single container element holding the slides as child `div`s. At any moment the runtime keeps a window of slides mounted/active around the current index. The invariant is: **always at least the previous, current, and next slide are loaded**, so navigating one step in either direction is instant and the incoming slide is ready before it is shown. That is a floor, not a cap: the window can be wider (a configurable view distance, reveal-style, section 2), but it never drops below current ± 1. Navigation is index-based: pressing an arrow key advances the index, the new current slide appears and the old one disappears, and the window slides with it. This is purely the deck-mode enhancement over the shared DOM: the scroll baseline and print path still hold every slide, so windowing never removes anything from the static artifact or export. Transitions (section 4) are the appear/disappear step between the outgoing and incoming current slide.

**Two separate distances: structure vs. heavy media.** The slide-mounting window (above) and the loading of expensive resources (images, video, embeds) are decoupled. Slide structure is cheap and can stay mounted across a modest window; heavy media should not all fetch on initial load, or a large deck's first paint stalls. So heavy resources carry their own, tighter loading horizon: fetch only when the slide is within N steps of the current index (e.g. lazy `loading`/`decoding` hints, deferred `src`/`srcset` swap-in, or a preload queue that primes media a few slides ahead of the cursor and releases it well behind). The two horizons are independent knobs: a slide `div` can be mounted for correct measurement and transitions while its images are still deferred until the cursor gets close. This keeps initial load fast on media-heavy decks without weakening the "prev/current/next always ready" navigation guarantee.

**The slide canvas is a hard bounding box.** The fixed-aspect canvas is not just a scaling target; it is the outer boundary for everything a slide draws, backgrounds included. This is a deliberate correction of reveal.js's behavior, where a slide background scales to fill the whole browser window rather than the slide, so a background image bleeds into the margins and the "slide" and the "window" are two different coordinate systems. In `emil.js` there is exactly one coordinate system: the slide canvas. When the viewport's aspect ratio does not match the deck's, the leftover space is inert margin around the canvas (styleable, but not part of any slide). Concretely:

- The canvas is a single element laid out at a fixed pixel basis (width `--emiljs-basis`, height `basis / aspect`), geometrically scaled to fit with CSS `zoom`, and centered in the viewport; the surrounding margin is a plain parent background.
- Per-slide backgrounds (color, image, gradient, video) are painted **on the canvas element**, so they are clipped to the slide box and honor its `border-radius`/`padding` like any other slide content. There is no separate full-window background layer.
- Because container-query units resolve against the canvas, `1cqw` means 1% of the slide, not 1% of the window. Author units are stable regardless of viewport size, which is what makes a background image "scale according to the slide."
- **Stable Canvas: resizing the window only rescales the canvas uniformly; it never reflows. This is a non-negotiable core guarantee of the project, not a best-effort trade-off.** Every element's position and size relative to the slide border is fixed at authoring time and holds at all viewport sizes: text, images, and any other element keep exactly the same placement within the box whether the slide is 400px or 4000px wide. There is no breakpoint reflow, no line-length change, no repositioning as the window grows or shrinks, at *any* size or resize path, not just at the handful of sizes a test happens to sample. A slide laid out at one size is the same slide, scaled, at every other size, so what the author sees is what every viewer sees. (This is why overflow clips rather than reflows, per the follow-up above, and why authoring against the fixed canvas is the model rather than responsive/fluid layout.) Any implementation technique that can violate this even rarely (e.g. a scaling mechanism whose intermediate values re-hint glyphs and can flip a wrap point at specific fractional sizes — see issue #231) is a bug to fix, not a trade-off to accept and document; the guarantee does not have exceptions.
- This composes with the theme cascade (5.6): backgrounds are theme/variant tokens resolved within the canvas scope, not window-level styling, and it survives the static scroll baseline and the print path unchanged because in every mode the canvas is still the bounding box (one slide per snap region / per printed page).

This constraint is upstream of the theme model, not a theme choice: a theme can restyle the canvas and the margin around it, but it cannot let content escape the box.

A direct payoff is **export fidelity, PDF especially**. Because the slide is a fixed-aspect box that never reflows (nothing depends on viewport size, only on the canvas), a printed page is just the canvas at the paper's dimensions: map one slide to one page, set the page box to the deck's aspect ratio, and the output is identical to the on-screen slide with no separate print layout to maintain. There is no "does it reflow at this width" ambiguity that makes reveal/Slidev/Marp PDF export fragile, no content bleeding past the page like a window-scaled background would. This is what lets the print path in the three-mode model stay a thin `@media print` layer rather than a second rendering engine, and it lowers the cost of the higher-fidelity exports (PNG/PPTX) that the feature floor (section 4) treats as wedge-adjacent: each is a snapshot of a self-contained, size-independent box.

**PPTX in particular becomes tractable, not just aspirational.** PowerPoint's own model is a fixed-size slide with absolutely positioned shapes measured in EMUs, which is exactly the fixed non-reflowing canvas we already have: every element has a known position and size relative to the slide border, so emitting a real (editable, not image-per-slide) PPTX is a coordinate mapping from canvas units to EMUs rather than a layout-reconstruction problem. This is the piece that makes Marp's export bar (section 4) reachable for us where it would otherwise be a large separate effort: the bounding-box constraint does most of the work. It stays wedge-adjacent and later-layer, not a launch requirement, but the design does not foreclose it: it makes it cheap.

### 5.3 Authoring format: Markdown, with `***` slide breaks and `---` frontmatter

Markdown is the authoring format (table stakes for a developer audience). Slide breaks use `***`; `---` fences are reserved exclusively for frontmatter, read by a preparser.

There are two kinds of `---`-fenced YAML block, distinguished only by position:
- **The first block, at the top of the document, is document-wide.** It sets deck-level config (title, theme, defaults that cascade to every slide).
- **Every other block is per-slide.** A `---` fence that opens a slide's content configures just that slide, and overrides the document defaults for it.

The association rule is positional: slides are delimited by `***`, and a `---` fence is per-slide when it is the first thing in a slide's content region.

**Slide-specific keys.** A per-slide fence configures the slide by naming pieces of the theme vocabulary (5.6), not by writing raw CSS. The envisioned per-slide keys:

```markdown
---
class: bold, center   # individual style classes, a list
variant: inverse      # a color bucket within the active theme
layout: two-column    # (tentative) a spatial-arrangement slot
---
```

- `class` applies one or more individual style classes (isolated properties).
- `variant` selects a color bucket within the active theme (e.g. an inverse/dark treatment), following the theme/variant distinction from the slidecrafting model.
- `layout` (**tentative**) would select a spatial-arrangement slot the theme provides (e.g. `two-column`). Whether `layout` is a distinct per-slide key, or whether spatial arrangement is folded into the theme/variant/class set instead, is still open.

`theme` is **document-only**: it is set once in the global frontmatter and selects the whole slide-template system for the deck. A per-slide fence cannot swap the entire theme; it narrows within the active theme via `variant`, `layout`, and `class`. This keeps the 5.6 cascade strictly layered (theme sits above the document scope, not inside per-slide scope).

**IDE support is a goal.** Both the global and per-slide YAML should have first-class editor autocomplete. Because the key vocabulary is well-defined (deck-level keys for the global block; `class`/`variant`/`layout` etc. per slide) and each block's scope is known from position, we can publish a JSON Schema (and where relevant a theme-aware one that knows the active theme's available variants/layouts/classes) so editors offer completion, validation, and hover docs for both scopes. This raises the authoring floor and reinforces the "select from the vocabulary rather than write raw CSS" model.

```markdown
---
title: My deck        # document-wide: applies to the whole deck
theme: default
---

# slide 1

***

---
class: center         # per-slide: applies to slide 2 only
---

# slide 2
```

Slide 1 here has no per-slide block, so it uses the document defaults. If slide 1 needs its own config, it carries its own fence directly under the document block (two blocks, separated by a blank line): the first is document-wide, the second opens slide 1.

```markdown
---
title: My deck        # document-wide
---

---
class: title          # per-slide: slide 1
---

# slide 1

***

# slide 2
```

**Why `***` and not `---` for slide breaks.** In CommonMark, a text line immediately followed by a line of `---` is a setext H2 heading, where the `---` is the underline. That rule collides with `---`-fenced frontmatter. Consider what looks like a per-slide config block:

```markdown
# hello world

---
class: center
---

# next slide
```

A stock parser does not see a metadata block. It sees the first `---` (blank line before it) as a thematic break, then `class: center` as a paragraph, then the second `---` as a setext underline turning that paragraph into a heading, equivalent to:

```markdown
# hello world

<hr>

## class: center

# next slide
```

The frontmatter silently becomes an `<h2>`. Reordering does not help; the collision depends only on a text line being directly followed by `---`.

A thematic break in CommonMark is three or more of `*`, `-`, or `_`, but only `-` and `=` act as setext underlines. So `*` and `_` are never ambiguous with a heading. Using `***` for slide breaks removes the collision while keeping the document valid CommonMark:

```markdown
---
format: emiljs
title: My deck
---

# hello world

***

---
class: center
---

# next slide
```

`___` would work identically but is easier to typo and harder to read, so `***` is the pick.

A bonus of keeping `---` out of the slide-delimiter role: **`h2` headers stay freely usable and easy to style.** Setext `h2` (a text line underlined by `---`) is exactly the syntax that collides with slide delimiters in `---`-splitting systems, so authors there must avoid it or fight the parser. Because `emil.js` splits on `***`, both setext and ATX (`##`) `h2` headings remain unambiguous ordinary content, and the class/variant styling layer (5.6) can target `h2` like any other element without special-casing the delimiter.

Two consequences:
- The separator swap only removes the *CommonMark* ambiguity. Stock Pandoc/CommonMark still will not *interpret* a mid-document `---`...`---` block as metadata (Pandoc reads only the top-of-document YAML block), so between-slides frontmatter requires our own preparser that lifts those fences out before handing the body to the Markdown parser, exactly as Slidev does.
- This native syntax diverges from Pandoc's `---`-based slide splitting. The Quarto output format (section 6) maps Pandoc's heading/`---` structure onto this contract in its template/Lua layer rather than sharing the separator glyph. That divergence is deliberate: native authoring stays unambiguous, and the Quarto path adapts to it.

### 5.4 Navigation: flat 1D

A single linear sequence of slides, like Slidev and Marp, not reveal's 2D nested vertical stacks. This avoids reveal's grid/linear hashing complexity and composes with the static-first model (5.2): a 1D deck maps cleanly onto a linear scroll baseline and a linear print document, whereas 2D nested stacks have no natural static or print representation.

### 5.5 Framework coupling: agnostic static-first core + official React renderer

The core is vanilla and framework-agnostic, so the accessibility+i18n wedge stays under our control and standalone hand-authored decks keep the static-first, portable baseline (5.2). React is **not** the core runtime.

Following the "one HTML contract, multiple front-ends" model (5.1), we ship an official React renderer that targets the same contract, mirroring reveal's vanilla-core-plus-React-renderer split. This serves the Quarto collaborative-writer / fast-preview infrastructure, which is React-based (html docs, revealjs, dashboards) and needs incremental DOM reconciliation on live edits rather than page reloads: in that context the React renderer owns the DOM and gets reconciliation for free. It is a concrete adoption path into the Quarto ecosystem (section 6). The Quarto side confirmed a React *renderer* against our contract meets their needs and React as the *core* runtime is not required.

Accepted cost: two renderers (vanilla + React) that must stay behavior- and a11y-compatible, the same maintenance burden reveal absorbs.

### 5.6 Theme model: hierarchical token cascade (active exploration)

This is the one area still being designed. The direction we are pursuing: theming as a genuine **cascade of scopes** rather than a flat stylesheet, composed with the frontmatter model (5.3), which already distinguishes document-wide from per-slide config.

Theme tokens resolve through a layered hierarchy, each layer overriding the one above:

**built-in defaults → theme → document (top frontmatter) → per-slide (`---` fence) → per-element/inline**

CSS custom properties are the natural substrate: they cascade for free and stay runtime-overridable, consistent with the static-first output (5.2). A theme is fundamentally a set of tokens plus rules, and each scope narrows or overrides tokens.

The theme vocabulary follows the four-level model from the slidecrafting book (https://slidecrafting-book.com/theme): a **theme** is a complete slide-template system (set once, document-wide); a **variant** is a color bucket within a theme (per-slide `variant:` key); a **layout** is a spatial-arrangement slot the theme provides (candidate per-slide `layout:` key, still tentative: see 5.3); and a **class** is an individual style property (per-slide `class:` list). Per-slide config (5.3) selects from this vocabulary rather than writing raw CSS, so the theme owns the cohesive presentation (text regions that do not overlap backgrounds, etc.) instead of authors hand-tuning it slide by slide.

`class` and `variant` resolve to plain **CSS classes**. A `class:`/`variant:` value in a fence is just a class name applied to the slide, and the styling behind it can come from three sources:
- **bundled in `emil.js`** (a baseline set that ships with the core),
- **shipped in an extension** (a distributable theme/class pack, the same extension surface the Quarto format uses in section 6), or
- **custom-written for the deck itself** (deck-local CSS the author adds).

Because these are ordinary CSS classes, they cost nothing at runtime and survive the static baseline and print path unchanged (5.2). This is also why per-slide config names classes rather than embedding style: the class layer is where the three sources compose.

**Location helper classes.** A bundled set of position helpers is a high-value part of the baseline class vocabulary: beyond `center`, the full grid of anchors, `top-left`, `top`, `top-right`, `left`, `right`, `bottom-left`, `bottom`, `bottom-right`, plus edge/corner variants and probably content-vs-slide alignment (align an element within its region vs. pin it to the slide box). These are only clean to offer *because* of the hard bounding box (5.2, section 3): the slide is a fixed coordinate system that never reflows, so "top-right" means one exact, size-independent place and renders identically on screen, in print, and in export. On a reflowing layout the same helper would be ambiguous. They apply at slide scope (positioning the slide's content) and as element-level classes via raw HTML passthrough (5.7) when an author wants to pin a single element, e.g. `<img class="bottom-right">`. Being ordinary CSS classes, they cost nothing at runtime and are overridable through the same cascade as any other class.

**Edge-clipping helpers.** The bounding box clips overflow by default (5.2), so the companion to the location helpers is a bundled set of classes for **intentional** edge behavior, turning that clip from an accident into a design tool. These cover the common edge cases an author actually wants:
- **Full-bleed / edge-bleed:** let an element run to the slide edge (or a chosen edge) with the box clipping it exactly at the boundary, so a `bottom-right` image can be deliberately cropped by the corner instead of shrunk to fit, the standard "decorative element hanging off the edge" look.
- **Per-side control:** bleed or clip on specific sides (`bleed-right`, `bleed-top`, etc.), composing with the anchor helpers so "pinned to the corner and cropped by it" is one declarative combination.
- **Clip vs. allow-overflow escape hatch:** a class to opt a specific element *out* of clipping where an author genuinely wants it to spill past the box, since clip-by-default should be overridable per element, not absolute.

These lean directly on the fixed canvas: because the edge is a stable, size-independent boundary, a clip or bleed looks the same at every viewport size and in export, so edge cropping is a reliable design choice rather than something that shifts when the window changes. This also addresses the overflow follow-up flagged in 5.2, giving authors declarative control over what happens at the boundary instead of only a clip-or-warn default.

**Image sizing: predictable by default, not fit-to-contain.** Images are *not* defaulted to a fit/`object-fit: contain`-style auto-fit. Reveal.js's habit of auto-fitting images into an implicit box makes sizing opaque: the rendered size is a function of container math the author cannot see, so "why is my image this size" has no answer in the source. Instead an image's default is its own natural/intrinsic sizing (author-set width/height in canvas units behaving predictably), so the size in the source is the size on the slide, one more consequence of the fixed canvas where units are stable. Fitting behavior (contain, cover, bleed) is then something an author **opts into** via a class (the edge/location helpers above), not a silent default. This keeps sizing legible: nothing resizes an image except the author, and when they do want fit-to-box behavior it is a named, visible choice.

**SCSS variables and YAML settings share one vocabulary (1:1).** Whatever the styling substrate settles into, the intent is that every SCSS variable a theme exposes maps *exactly* to a YAML setting name, and vice versa: the same named token is what an author reaches for whether they are compile-time authoring a theme in SCSS or overriding at a cascade scope (document frontmatter or a per-slide fence) in YAML. There is no separate, parallel naming scheme for the two surfaces. The SCSS-to-CSS-var bridge (5.2) is what makes this coherent: a SCSS variable compiles to a CSS custom property, and a YAML key resolves to that same property at its scope, so the compile-time and runtime-overridable views are two spellings of one vocabulary. The concrete payoff is the everyday case: changing the header color on a single slide is one line in that slide's fence naming the same token the theme's SCSS defines (e.g. `header-color: ...`), not a hand-written CSS rule and not a differently-named per-slide knob. This keeps the "select from the vocabulary rather than write raw CSS" model (5.6) honest all the way down, and it is what a theme-aware JSON Schema (5.3) can enumerate for autocomplete, since the key list is literally the theme's variable list.

Questions to work through in this exploration:
- The token vocabulary (color, type scale, spacing, layout slots) and how stable it must be for third-party themes.
- Whether authors override at the token layer only, or can also reach the raw cascade.
- How per-slide theme overrides interact with the fixed-canvas / container-query scaling from the static-first work.
- How much of Marp's pure-CSS authoring ergonomics vs. a structured token file we adopt.

Lowest-barrier authoring (Marp-style pure CSS) and a structured hierarchical token system are not mutually exclusive; the exploration aims to get both.

### 5.7 Injecting raw CSS and HTML

Authors can drop into raw CSS and HTML directly in the document, with **no new syntax**: CommonMark already passes block and inline HTML through, and the static-first output (5.2) is just HTML, so a `<div>`, a custom element, or a `<style>` block written mid-document already lands in the artifact. Raw HTML passthrough is the injection mechanism; we do not add a dedicated `css:` frontmatter key. This keeps the escape hatch trivial and greppable, and it composes with the class/variant model (5.6): the common case is selecting named classes, and raw injection is the escape hatch when a deck needs something the vocabulary does not cover.

**Exception: fenced-div wrapper syntax (issue #117).** Raw HTML remains the general injection escape hatch, but wrapping a *run of Markdown blocks* in a container is a narrow, common enough case (asymmetric pane layouts, callout-style asides — see issue #79's pane primitive) to earn dedicated authoring sugar: `::: {.panes}` … `:::` opens/closes a `<div>`, colon-count-nested Pandoc-style. The justification is CommonMark's own HTML-block rules, not a vocabulary gap: a raw `<div>...</div>` wrapped around block-level Markdown content is fragile (surrounding blank lines and indentation can cause the wrapped content to stop being parsed as Markdown at all), so the escape hatch that works cleanly for a single element doesn't work cleanly for a wrapper around several. Fenced-div syntax is authoring ergonomics on top of the same underlying `<div>`, not a second injection mechanism: it takes the same `{.class #id}` attribute syntax (5.6/issue #82) any other element already gets, composes with the class/variant model exactly as raw HTML would, and is still gated by the sanitizer allowlist at the untrusted-input boundary described above.

**Trust boundary: trusted authoring, gate untrusted input.** Raw injection is allowed by default for first-party/local authoring (the author owns their own deck). The security allowlist (the Marp technique in section 2) engages at the converter layer when rendering untrusted input, so injection freedom for hand-authored decks does not become an injection vector when `emil.js` renders content it did not author. The boundary is where the input's provenance changes, not in the raw engine.

**`emil.js` is a standalone library first; Quarto is an optional way in, not the foundation.** It is fully usable on its own (hand-authored decks, no Quarto involved), and Quarto integration is a supported-but-optional layer on top. Reveal compatibility is not a goal: trying to be a better reveal is the "reveal.js but again" trap (section 1), and it forecloses the design freedom the accessibility+i18n wedge depends on (reveal compatibility means inheriting reveal's markup, keyboard model, and DOM contract). `emil.js` is a clean-sheet engine.

Because it is standalone-first, the core library defines its own HTML/markup contract on its own terms. The Quarto path is a **new Quarto output format** built *against* that contract: a custom format/extension that renders `.qmd` to `emil.js` HTML, sitting alongside `format: revealjs` rather than layering on top of it. Quarto authors stay in the `.qmd` pipeline (a real adoption path for the R/Quarto ecosystem) without the core library depending on Quarto in any way.

Implications:
- The `emil.js` HTML contract is designed standalone-first, but kept clean enough that a Lua filter / template can target it. Pandoc's slide model splits on headings and produces a specific HTML structure; a reasonable contract keeps mapping Pandoc output onto it a template concern rather than forcing compromises into the core DOM.
- The Quarto format is a separate, optional workstream (Quarto extension: `_extension.yml`, a template, likely Lua filters, and a bundled `emil.js` runtime). It ships independently of the core library and is not a launch requirement.
- The accessibility+i18n wedge composes especially well here: it fixes gaps the Quarto `revealjs` format currently inherits from reveal, a concrete, demonstrable reason for a Quarto user to reach for the `emil.js` format. The official React renderer (5.5) is the direct integration point for the React-based Quarto collaborative-writer / fast-preview infrastructure.

### 5.8 Direct manipulation: engineered for from the start, layered above the core

WYSIWYG **direct manipulation** (drag to reposition, resize/rotate handles, in-place text editing, per-element property tweaks like opacity or radius) is a first-class design target from the beginning, in the shape of `quarto-revealjs-editable` but native and built into the contract rather than bolted onto a foreign runtime. "Engineered for from the start" means the **core** carries the invariants direct manipulation needs, even though the manipulation feature itself does **not** live in the core library:

- The fixed bounding-box canvas (5.2) is what makes it tractable at all: an element's position and size are absolute in canvas units and never reflow, so "drop it here" has one unambiguous meaning that is identical on screen, in print, and in export. Dragging on a reflowing/responsive layout has no stable target; on our canvas it does.
- Write-back-to-source goes through the parser and re-serializes (the principle in section 3), never regex-patching text. The stable id/anchor scheme called for there is what lets a manipulated element map back to its source node, so an edit made by dragging lands as a clean diff in the `.md` (or `.qmd`) rather than a rerender.
- The theme/class/variant vocabulary (5.6) is the natural target for property edits: a manipulation writes back a `class`/`variant` selection or a scoped token override, staying inside the "select from the vocabulary" model rather than emitting ad-hoc inline CSS, with raw injection (5.7) as the escape hatch only when needed.

The feature itself ships **above** the core, as an editor/extension layer (and it is a strong fit for the official React renderer of 5.5, which already owns the DOM and gets reconciliation on live edits for free, the same infrastructure the Quarto collaborative-writer path uses). Keeping it out of the core preserves the static-first baseline (5.2): a deck stays a portable static artifact, and direct manipulation is an authoring-time enhancement on top, not a runtime dependency of the slides themselves. What the core owes it is only the invariants above, designed in now so the editor layer is not fighting the engine later.

### 5.9 Core surface: minimal core, opt-in everything else (open question)

**What belongs in the core versus in an extension is a big open question, not yet settled.** The direction being pursued: keep the core base as small as possible (the slide/canvas model, the bounding box, deck/scroll/print modes, keyboard nav, the windowing runtime, the theme-token substrate) and make everything else something a user **opts into**, rather than shipping a large batteries-included bundle that every deck pays for. Fragments, transitions, math, code highlighting, presenter view, the plugin/event layer, direct manipulation (5.8), converters (section 7), and even individual themes are candidates to live outside the base.

Two framings of the same goal, and the exploration will land somewhere between them:
- **Opt-in features:** a small core plus explicitly added capabilities, so a simple deck stays tiny and only grows as the author reaches for more.
- **Opt-out / measurable bundling:** even where features are included by default, the build must be able to *tell you what it bundled and why* and drop what a deck does not use (Slidev's feature auto-detection + compile-time dead-code elimination, section 2). The goal there is not forcing manual opt-in for everything but keeping bundles honestly small and legible.

This composes with decisions already made: the static-first baseline (5.2) means many "features" are already just CSS or absent rather than runtime weight; the class/variant vocabulary (5.6) already sources styling from core, extension, or deck-local without the core owning all of it; and the front-end split (5.1, 5.5) means the same minimal core backs the CLI, browser entry, React renderer, and Quarto format. Questions to work through: where exactly the core/extension line falls (which of the feature-floor items in section 4 are core vs. opt-in), what the extension API surface is, whether the default distribution is opt-in-small or opt-out-measurable, and how a deck author discovers and inspects what a given build actually includes.

**Convention-based extension loading (a candidate).** One ergonomic option under consideration: a conventional folder in the project (e.g. `extensions/` or `_extensions/`, mirroring Quarto's `_extensions/`) whose contents are **auto-discovered and applied to the deck without an enable line in the Markdown**. Drop an extension in the folder and it is active; the frontmatter stays clean. This lowers the opt-in cost to "put the file there" and pairs naturally with the minimal-core direction: the base ships tiny, and a deck grows by what is physically present in its folder rather than by config bookkeeping. Trade-offs the exploration must weigh:
- **Implicit vs. explicit.** Zero-config is convenient but makes behavior depend on folder contents that are not visible in the source file; a reader of the `.md` alone cannot see what is active. A middle path is auto-discovery *with* a generated/inspectable manifest (feeding the "what did this build include" answer above), or auto-load-by-default with an explicit opt-out in frontmatter.
- **Provenance and trust (5.7).** Auto-applying whatever sits in a folder is fine for first-party/local authoring but is exactly the untrusted-input boundary the security allowlist guards; auto-loading must not become an injection vector when a deck is rendered from content whose folder the renderer did not author.
- **Ordering and conflicts.** Multiple auto-loaded extensions need a defined resolution order (and where they land in the theme cascade of 5.6), so "just drop it in" still has predictable results.
- **Reproducibility.** Folder-driven loading should still be deterministic and portable (the folder travels with the deck, versions are pinnable), so a deck renders the same for everyone who has the same project.

### 5.10 Timed / auto-advancing slides

Support for **timed slides** that advance automatically after a set duration, for kiosk/looping/self-running decks. It is configured through the existing frontmatter model (5.3): a document-wide default (e.g. `autoplay: 20s`) that cascades, overridable per slide (a slower slide can set its own duration, or opt out), consistent with how every other setting layers. Auto-advance can also loop the deck and compose with fragments (step through a slide's reveals on the same timer before moving on).

This is a **JS deck-mode enhancement** (5.2): it drives the same index-based navigation the arrow keys do, over the same windowed container, so nothing new is needed structurally and the static scroll and print paths simply ignore it (a timed deck still degrades to a readable static artifact).

Accessibility is not optional here, it is the wedge (section 1): auto-updating content is exactly what WCAG 2.2.2 (Pause, Stop, Hide) governs, and the incumbents' auto-advance is a known a11y weak spot. So timed mode ships with **pause/stop controls by default** (keyboard and visible UI), honors `prefers-reduced-motion` (auto-advance should not silently run for users who asked motion to stop, or at minimum must be trivially pausable and not reset focus), and never traps the user, manual navigation always overrides the timer. Building the accessible controls in from the start, rather than exposing a raw timer, is what keeps this feature consistent with the wedge instead of undercutting it. Whether timed mode is core or an opt-in extension is subject to the 5.9 core-surface question.

### 5.11 AI authoring story: clean contract + parser + a set of usable skills

AI-assisted authoring is treated as a first-class adjacent direction (section 1), and the design pursues it not as a bolted-on chat feature but as a **consequence of decisions already made**. The bet: an AI (an agent, an editor assistant, an LLM in a loop) is just another front-end onto the same source/HTML contract (5.1), so the same properties that make the deck good for humans make it good for a model. Three pillars:

- **A clean, legible design is the substrate.** The authoring format is plain Markdown with a small, well-defined vocabulary (`***` slide breaks, `---` frontmatter, `class`/`variant`/`layout` keys, 5.3), the styling surface is "select from a named vocabulary rather than write raw CSS" (5.6), and the emitted DOM is minimal and predictable (5.4). This is exactly what a model handles well: a small orthogonal vocabulary with few special cases is easier to generate correctly, and the fixed bounding-box canvas (5.2) means layout has one unambiguous meaning ("top-right" is one exact place) rather than reflow math a model has to guess at. An AI editing an `emil.js` deck is choosing from the same enumerable vocabulary a JSON Schema already describes (5.3), so its output space is constrained and checkable.
- **The parser is the safe read/write interface.** The write-back-to-source principle (section 3, 5.8) means edits go through the parser and re-serialize rather than regex-patching text, and the stable id/anchor scheme maps a rendered element back to its source node. That is precisely the interface an AI needs to make *surgical, reviewable* edits: "change this slide's header color", "reorder these two slides", "add an alt text to this image" become structured operations that land as clean diffs in the `.md`, not a full rerender or a fragile string edit. The parser gives the model a typed surface to act on and gives the human a reviewable diff to accept, the same machinery direct manipulation (5.8) already requires.
- **A selection of usable skills, not a monolithic "AI mode".** Rather than one opaque generate-a-deck button, the direction is a set of **discrete, composable skills** an agent can invoke against the contract: generate a first draft from an outline, restyle/apply a theme, fix accessibility gaps (alt text, contrast, reading order, the wedge of section 1), translate/localize a deck (i18n, also the wedge), convert from a competitor deck (the converters of section 7 are themselves an AI-adjacent skill), tighten overflowing slides against the fixed canvas, or suggest a layout from content. Each skill is a narrow, inspectable operation over the parser + vocabulary, which keeps the AI story honest with the rest of the design: skills live **above** the core (like direct manipulation and extensions, 5.8/5.9), so the static-first artifact never depends on any of them, and the core owes them only the same invariants (clean contract, stable ids, enumerable vocabulary) it already provides.

The through-line: we do not design a separate "AI system", we make the human-facing contract clean and structured enough that AI is a natural client of it. The accessibility+i18n wedge (section 1) is a particularly strong fit here, since a11y-repair and translation are high-value, well-scoped skills that showcase the wedge and the AI story at once. Where exactly skills ship (bundled vs. extension), the agent/skill API surface, and how much runs locally vs. against a hosted model are open questions, tracked with the core-surface question (5.9).

## 7. Migration: converters from the competitors (aspirational)

A goal (an **attempt**, not a launch commitment) is to ship converters that read a competitor deck and emit `emil.js` source: **reveal.js, Slidev, and Marp → `emil.js`**. The aim is a low-friction migration path so existing decks are not a reason to stay put, reinforcing the adoption story alongside the Quarto path (section 6).

This is import/migration, **not compatibility**, and the distinction matters. Section 6 rejects *reveal compatibility* as a goal because a shared runtime/markup contract would force `emil.js` to inherit reveal's DOM, keyboard model, and class conventions, foreclosing the accessibility+i18n wedge (section 1). A converter has no such coupling: it runs once, translates source, and produces idiomatic `emil.js` that then lives entirely in our own contract. Nothing about a converter constrains the core design.

Architecturally a converter is just another front-end onto the single source/HTML contract (5.1), the same shape as the CLI, the browser entry, and the Quarto format: a parser for the source dialect plus an emitter to `emil.js` Markdown. Realistic expectations:
- Coverage is best-effort. Slide splitting, headings, incremental reveals, speaker notes, and per-slide config map well; deeply framework-specific features (Slidev Vue components, reveal plugins, Marp custom directives) may convert partially or emit a flagged TODO rather than silently dropping.
- The target is clean `emil.js` source a human can then edit, not a pixel-perfect one-shot reproduction.
- Direction is competitor → `emil.js` (migration *in*). Export the other way is out of scope unless we decide otherwise.

---

*Companion document: `RESEARCH-existing-slide-libraries.md` (the competitive analysis this is built on).*
