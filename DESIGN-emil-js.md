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
- Config overridable via URL query params, enabling shareable parameterized links and zero-JS entry into alternate modes.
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
- Fixed-canvas scaling is pure CSS (`aspect-ratio` + container-query units), avoiding runtime transform math and polyfill dependencies (section 5).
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
- Fixed-canvas scaling.
- A plugin/extension API.
- A lifecycle/event or directive model.

Marp additionally raises the export bar (PPTX, PNG/JPEG, outlines); we match it only where export fidelity is part of the wedge.

## 5. The plan: core design decisions

These are the choices that shape everything downstream. All are settled except the theme model (5.6), which is an active exploration with a stated direction.

### 5.1 Build step: yes, an author-side md → html build

There is an author-side build step that transforms Markdown to HTML. The `***`/`---` frontmatter syntax (5.3) already requires a preparser to lift mid-document fences before the Markdown parser runs, so a transform step exists regardless: "no build at all" was never actually on the table. The build is a transform, not a framework bet.

The author-side build is distinct from any viewer-side runtime requirement (there is none; see 5.2). Scope: md → html first, with build-time export (PDF/PNG/PPTX, social cards) and dev-server HMR as later layers on the same pipeline. The parser and emitter are environment-agnostic, so one core backs a Node CLI, an optional browser/CDN entry, and the Quarto format (section 6) as parallel front-ends onto a single HTML contract.

### 5.2 Output: static-first, JS as progressive enhancement

The build emits accessible static HTML that fully renders, navigates, and prints with zero JavaScript. JS is an enhancement layer on top, never load-bearing. This makes the accessibility+i18n wedge structurally enforced rather than promised: the no-JS baseline *is* the accessible artifact, so accessibility cannot rot behind an enhancement, and the Marp anti-pattern of features silently no-op'ing in export/print is designed out.

A proof of concept confirmed the two historically JS-only features fall out of modern CSS:
- **Fixed-canvas scaling** via `aspect-ratio` + container-query units (`cqw`/`cqh`), replacing reveal's JS transform math and Marp's `foreignObject` SVG trick with no polyfill.
- **One DOM, multiple render modes** as **scroll** (no-JS baseline, CSS scroll-snap) / **deck** (JS enhancement, one slide at a time) / **print** (`@media print`, one slide per page), all sharing one DOM with no build-time fork.

Fragments are fully visible without JS and only hidden/stepped in JS deck mode, so nothing vanishes from print or export. Keyboard nav uses `KeyboardEvent.key`. Known follow-ups: fixed-aspect canvases clip overflow rather than reflow (needs a fit-text helper or overflow warning), and no-JS deep linking via `:target` is a candidate next step.

### 5.3 Authoring format: Markdown, with `***` slide breaks and `---` frontmatter

Markdown is the authoring format (table stakes for a developer audience). Slide breaks use `***`; `---` fences are reserved exclusively for frontmatter, read by a preparser.

There are two kinds of `---`-fenced YAML block, distinguished only by position:
- **The first block, at the top of the document, is document-wide.** It sets deck-level config (title, theme, defaults that cascade to every slide).
- **Every other block is per-slide.** A `---` fence that opens a slide's content configures just that slide, and overrides the document defaults for it.

The association rule is positional: slides are delimited by `***`, and a `---` fence is per-slide when it is the first thing in a slide's content region.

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

Two consequences:
- The separator swap only removes the *CommonMark* ambiguity. Stock Pandoc/CommonMark still will not *interpret* a mid-document `---`...`---` block as metadata (Pandoc reads only the top-of-document YAML block), so between-slides frontmatter requires our own preparser that lifts those fences out before handing the body to the Markdown parser, exactly as Slidev does.
- This native syntax diverges from Pandoc's `---`-based slide splitting. The Quarto output format (section 6) maps Pandoc's heading/`---` structure onto this contract in its template/Lua layer rather than sharing the separator glyph. That divergence is deliberate: native authoring stays unambiguous, and the Quarto path adapts to it.

### 5.4 Navigation: flat 1D

A single linear sequence of slides, like Slidev and Marp, not reveal's 2D nested vertical stacks. This avoids reveal's grid/linear hashing complexity and composes with the static-first model (5.2): a 1D deck maps cleanly onto a linear scroll baseline and a linear print document, whereas 2D nested stacks have no natural no-JS or print representation.

### 5.5 Framework coupling: agnostic static-first core + official React renderer

The core is vanilla and framework-agnostic, so the accessibility+i18n wedge stays under our control and standalone hand-authored decks keep the static-first, portable baseline (5.2). React is **not** the core runtime.

Following the "one HTML contract, multiple front-ends" model (5.1), we ship an official React renderer that targets the same contract, mirroring reveal's vanilla-core-plus-React-renderer split. This serves the Quarto collaborative-writer / fast-preview infrastructure, which is React-based (html docs, revealjs, dashboards) and needs incremental DOM reconciliation on live edits rather than page reloads: in that context the React renderer owns the DOM and gets reconciliation for free. It is a concrete adoption path into the Quarto ecosystem (section 6). The Quarto side confirmed a React *renderer* against our contract meets their needs and React as the *core* runtime is not required.

Accepted cost: two renderers (vanilla + React) that must stay behavior- and a11y-compatible, the same maintenance burden reveal absorbs.

### 5.6 Theme model: hierarchical token cascade (active exploration)

This is the one area still being designed. The direction we are pursuing: theming as a genuine **cascade of scopes** rather than a flat stylesheet, composed with the frontmatter model (5.3), which already distinguishes document-wide from per-slide config.

Theme tokens resolve through a layered hierarchy, each layer overriding the one above:

**built-in defaults → theme → document (top frontmatter) → per-slide (`---` fence) → per-element/inline**

CSS custom properties are the natural substrate: they cascade for free and stay runtime-overridable, consistent with the static-first output (5.2). A theme is fundamentally a set of tokens plus rules, and each scope narrows or overrides tokens.

Questions to work through in this exploration:
- The token vocabulary (color, type scale, spacing, layout slots) and how stable it must be for third-party themes.
- Whether authors override at the token layer only, or can also reach the raw cascade.
- How per-slide theme overrides interact with the fixed-canvas / container-query scaling from the static-first work.
- How much of Marp's pure-CSS authoring ergonomics vs. a structured token file we adopt.

Lowest-barrier authoring (Marp-style pure CSS) and a structured hierarchical token system are not mutually exclusive; the exploration aims to get both.

## 6. Quarto

**`emil.js` is a standalone library first; Quarto is an optional way in, not the foundation.** It is fully usable on its own (hand-authored decks, no Quarto involved), and Quarto integration is a supported-but-optional layer on top. Reveal compatibility is not a goal: trying to be a better reveal is the "reveal.js but again" trap (section 1), and it forecloses the design freedom the accessibility+i18n wedge depends on (reveal compatibility means inheriting reveal's markup, keyboard model, and DOM contract). `emil.js` is a clean-sheet engine.

Because it is standalone-first, the core library defines its own HTML/markup contract on its own terms. The Quarto path is a **new Quarto output format** built *against* that contract: a custom format/extension that renders `.qmd` to `emil.js` HTML, sitting alongside `format: revealjs` rather than layering on top of it. Quarto authors stay in the `.qmd` pipeline (a real adoption path for the R/Quarto ecosystem) without the core library depending on Quarto in any way.

Implications:
- The `emil.js` HTML contract is designed standalone-first, but kept clean enough that a Lua filter / template can target it. Pandoc's slide model splits on headings and produces a specific HTML structure; a reasonable contract keeps mapping Pandoc output onto it a template concern rather than forcing compromises into the core DOM.
- The Quarto format is a separate, optional workstream (Quarto extension: `_extension.yml`, a template, likely Lua filters, and a bundled `emil.js` runtime). It ships independently of the core library and is not a launch requirement.
- The accessibility+i18n wedge composes especially well here: it fixes gaps the Quarto `revealjs` format currently inherits from reveal, a concrete, demonstrable reason for a Quarto user to reach for the `emil.js` format. The official React renderer (5.5) is the direct integration point for the React-based Quarto collaborative-writer / fast-preview infrastructure.

---

*Companion document: `RESEARCH-existing-slide-libraries.md` (the competitive analysis this is built on).*
