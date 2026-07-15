# Existing HTML Slide Libraries: reveal.js vs Slidev vs Marp

A competitive analysis of the three leading HTML-slides projects, based on two passes of in-depth source exploration of the local checkouts: reveal.js (v6.0.1), Slidev (v52.x), and the Marp ecosystem (Marpit 3.2 / marp-core 4.3 / marp-cli 4.4 / marp-vscode 3.5).

This document is purely descriptive: what these projects are and how they work. For what it implies for `emil.js` (the wedge, ideas to adopt, open decisions), see `DESIGN-emil-js.md`.

*No source code from any project was copied; this is an architectural and feature study.*

---

## TL;DR

The three occupy three distinct points on a spectrum, and that spread is the most important thing to internalize.

- **reveal.js** is a self-contained, framework-agnostic **runtime**. You author slides as HTML `<section>` elements, load one script, and it runs anywhere with no build step. Signature choices: 2D navigation (horizontal topics with nested vertical stacks), fixed logical resolution scaled to fit, and a mature imperative JS API. A JS runtime is required to display slides. The business model is OSS as a funnel into the commercial Slides.com editor.
- **Slidev** is a developer **toolchain** on Vue 3 + Vite + UnoCSS. You author one Markdown file; a build pipeline compiles each slide into a Vue component/route. Signature advantage: "everything is just Vue," giving authors the whole npm ecosystem, HMR, and rich exports. It carries deep Vue lock-in, and a full Vue app runtime is required.
- **Marp** is a layered **transform engine** (Markdown + CSS becomes static HTML + inlined CSS) with **no client-side JS runtime required**. Signature choice: the output is just `<section>` elements and one CSS string, printable straight to PDF and embeddable anywhere. Interactivity (navigation, transitions, presenter view) is an optional tool/template layer, not a core dependency.

---

# PART I: Strategic Overview

## 1. Architecture

### reveal.js
A self-contained runtime, no build step required to author. As of v6 the toolchain was rewritten to Vite 8 + TypeScript 6; core logic is still `js/reveal.js` (plain JS) but config and types are TS. Build emits dual CJS + ESM plus a separate ES5 UMD legacy bundle, and each bundled plugin builds independently. The core pattern is controller/dependency-injection: a central `Deck` class delegates to ~20 small controllers (`Backgrounds`, `Fragments`, `Overview`, `Keyboard`, `Location`, `Controls`, `Touch`, `Notes`, `AutoAnimate`, `ScrollView`, `PrintView`, and so on), each holding a back-reference to the deck. It supports multiple instances per page (`new Reveal(el, opts)`) with a legacy global singleton shim that queues pre-init calls, and it ships a React wrapper (`@revealjs/react`) in-repo.

### Slidev
A monorepo (pnpm) with clean layering: `@slidev/parser` (pure Markdown-to-structure parser, reused by the CLI, the VS Code language server, and the prettier plugin), `@slidev/cli` (Node/Vite orchestration), `@slidev/client` (the browser Vue app), `@slidev/types` (shared contracts), plus scaffolders and a VS Code extension. Slides compile through a ~19-plugin Vite chain into vue-router routes, each a lazy async Vue component with fine-grained per-slide HMR.

### Marp
Layered packages under `@marp-team`, with a strictly one-directional dependency chain (marpit, then marp-core, then marp-cli, then marp-vscode):
- `@marp-team/marpit` is "the skinny framework": a pure Markdown+CSS to HTML+CSS transform with no themes, no JS runtime, and no opinions. It is thin orchestration over markdown-it plus a PostCSS theme engine, built with plain Babel (it is a library of small modules).
- `@marp-team/marp-core` is the practical "Marp Markdown" flavor: bundled themes, emoji, math, syntax highlighting, and auto-scaling. Built with Rollup (it bundles SCSS, a browser script, and Node/browser entries).
- `@marp-team/marp-cli` is the CLI plus local server, preview, and exporters. Rollup plus single-binary packaging.
- `marp-vscode` injects Marp into VS Code's built-in Markdown preview; webpack with node/web/preview targets.

The engine/default-converter/tool split is Marp's headline architectural idea: the transform engine is decoupled from styling and tooling, so any layer is swappable (marp-cli accepts arbitrary custom engines).

Common thread across all three: each keeps a framework-agnostic core separate from render, build, and styling. reveal's controller/DI, Slidev's pure-parser separation, and Marp's layering are three independent expressions of the same principle, which keeps tooling cheap to build.

## 2. Authoring Model

| | reveal.js | Slidev | Marp |
|---|---|---|---|
| Source | HTML `<section>`s | Single Markdown file | Markdown + CSS |
| Slide split | DOM structure | `---` (skips code/comments) | `---` thematic break |
| Nesting | Nested `<section>` = 2D | Flat 1D | Flat 1D |
| Config | JS object + `data-*` + URL query | YAML frontmatter (head/per-slide) | Directives: YAML frontmatter *or* HTML comments |
| Components | Raw HTML / any JS | Any Vue component, auto-imported | Plain HTML (allowlisted); no component API |
| Notes | `<aside class="notes">` / `data-notes` | **Last** HTML comment | **All** non-directive HTML comments |
| Composition | One file / `data-markdown` external | `src:` imports | Per-file |

Notable specifics:
- reveal Markdown attribute syntax: `<!-- .slide: ... -->` sets attributes on the section, `<!-- .element: ... -->` on the preceding element (or the last `<li>` of a list). `animateLists:true` auto-wraps every `<li>` as a fragment.
- Slidev named-slot sugar: `::right::` / `::title::` markers compile to `<template v-slot:name>` blocks (via a markdown-it fork rule), which is how layouts like `two-cols` receive content; slot props are exposed.
- Marp directive ergonomics: global directives, local directives (which cascade forward), and `_`-prefixed spot directives (single-slide-only). Feature keywords hidden in comments (`# <!-- fit -->`) keep the Markdown a valid plain document. Header/footer render inline markdown only, not block content.

reveal's config precedence chain (defaults, then `configure()`, then constructor, then `initialize()`, then URL query params) is a standout: any option is overridable via `?transition=zoom`, and query params give zero-JS entry into alternate modes (`?print-pdf`). Slidev's dual frontmatter syntax (a YAML block or a ` ```yaml ` fence) elegantly disambiguates the first separator.

## 3. Feature Set Comparison

| Feature | reveal.js | Slidev | Marp |
|---|---|---|---|
| Incremental reveals | Fragments (fade-*, grow, shrink, highlight-*; `.r-stack` overlay pattern) | `v-click`/`v-clicks`/`v-after`/`v-switch`, auto-counted clicks | Fragments **only** for `*`-bullets / `)`-ordered lists |
| Transitions | none/fade/slide/convex/concave/zoom | fade, slide-*, View Transitions API | ~30 named transitions (bespoke template, View Transitions API) |
| "Morph" | **Auto-Animate** FLIP engine (incl. line-level code) | **Shiki Magic Move** (code diffs) | none |
| Backgrounds | color/gradient/image/video/iframe + parallax; `data-background-interactive` | Layout-driven + global layers | Image backgrounds incl. **split** (`bg left:33%`) + **multiple/advanced** (SVG) |
| Sizing | Fixed 960×700 scaled to fit; `.r-stretch`/`.r-fit-text` helpers | Fixed canvas CSS-scaled | Fixed px (1280×720); **inline-SVG `foreignObject`** scaling |
| Code highlighting | highlight.js, animated line stepping | **Shiki** + Twoslash, code groups, copy | highlight.js + auto-shrink to fit |
| Live/runnable code | none | **Monaco** (edit/run/write) + pluggable runners | none |
| Math | KaTeX or MathJax 2/3/4 | KaTeX (auto-detected) | **MathJax (default)** or KaTeX |
| Diagrams | none | Mermaid + PlantUML | none |
| Drawing/annotation | Pointer/laser | **drauu** (persisted) + `v-mark` (rough-notation) | none |
| Emoji | none | Iconify components | **twemoji** SVG shortcodes |
| Draggable elements | none | **`v-drag`** (persists to source, dev-only) | none |
| Presenter view | Separate window (postMessage + heartbeat) | `/presenter/` route + camera | Separate window (localStorage sync), TSX-authored |
| Recording | none | RecordRTC + webcam | none |
| Export | PDF (print CSS); scroll/overview | **PDF/PNG/PPTX/MD** (Playwright) + SPA build | **HTML/PDF/PPTX/PNG/JPEG/notes**; editable PPTX via LibreOffice; PDF outlines |
| Remote control | Multiplex (socket.io, external) + postMessage | `--remote`, `--tunnel`, QR | Multi-window sync (localStorage) |
| Lightbox | `data-preview-image/video/link` overlays | none | none |
| Markdown | Optional plugin | Core | Core |
| Atomic CSS | none | UnoCSS | none |
| Client JS runtime | **Required** | **Required** (full Vue app) | **Not required** (optional bespoke template) |
| Themes | 16 SCSS themes, `--r-*` vars | npm packages (`slidev-theme-*`) + addons | Pure CSS + `@theme` metadata; 3 bundled |
| **Accessibility** | Live region + ARIA; **no reduced-motion/contrast/color-scheme** | **Weak** (3 files use ARIA) | Semantic HTML allowlist; **no ARIA scaffolding** in static output |
| **i18n / RTL** | keyCode-based keys (fragile); manual RTL | **None** (hardcoded English UI); minimal RTL | `lang` directive; RTL only via raw HTML `dir` |

Positioning read:
- **reveal.js** is a mature, portable-ish runtime with a distinctive Auto-Animate and 2D model, the richest imperative API, and a strong theme library.
- **Slidev** is the most powerful for developers (live code, diagrams, HMR, ecosystem, drawing, recording), with the heaviest toolchain and Vue lock-in.
- **Marp** is the simplest and most portable, with the most robust output (static HTML/CSS that prints anywhere) and the widest export (including editable PPTX). It trades away dynamic/reactive content and rich in-slide interactivity.

## 4. Theming & Extensibility

- **reveal.js** uses two-layer theming from one variable set: SCSS `$vars` compile a theme, and every var is re-exposed as a `--r-*` CSS custom property, so authors can recompile or override at runtime. Plugins are `{ id, init(reveal)?, destroy()? }` and init serially (the deck fires `ready` after all resolve). The public API is large (nav methods, toggles, dozens of getters, `getState/setState`, keyboard bindings, a DOM-dispatched event bus). There is no plugin registry: discovery is GitHub/npm only, and the project explicitly refuses plugin PRs.
- **Slidev** distributes themes and addons as npm packages that contribute layouts, components, styles, UnoCSS config, and defaults. `slidev theme eject` localizes a theme. Extensibility comes via typed `define*Setup` files, preparser hooks, markdown/code transformers, drop-in `components/`, and a rich reactive `$slidev` global context. A theme's `engines.slidev` is semver-checked against the running CLI.
- **Marp** themes are pure CSS with metadata comments (`@theme`, `@size` for author-constrained presets, `@auto-scaling`), and themes can `@import` each other. Extensibility comes via `Marpit#use()` (which auto-detects markdown-it vs PostCSS plugins), `customDirectives.global/.local`, and the marp-cli `--engine` flag (any Marpit subclass or a functional engine `(opts) => Marpit`). Setting `script:false` lets an embedder supply its own browser runtime.

## 5. Engine Internals (the "how it renders" layer)

- **reveal.js**: fixed logical resolution transform-scaled to fit, with a `disableLayout` escape hatch. View-distance windowing (`viewDistance`/`mobileViewDistance`) lazy-loads and unloads slides and media (`data-src`) to keep large decks light. Multiple render modes come off one DOM (deck / scroll / print), including a responsive auto-switch to scroll view below `scrollActivationWidth`.
- **Slidev**: a pure line-scanner parser produces `SourceSlideInfo[]`; a ~19-plugin Vite chain generates virtual modules per slide (`/@slidev/slides/<n>/md`) compiled to async Vue components mapped to vue-router routes, with per-slide `import.meta.hot` HMR. Heavy dependencies (KaTeX/Monaco/Mermaid) are wired in only when `detectFeatures()` finds them; some config changes HMR live, others force a debounced dev-server restart.
- **Marp**: a thin layer over markdown-it with an ordered ~15-plugin chain (comments/directives, slide split, directive apply, header/footer, heading divider, inline-SVG wrap, image/background, fragments, collect). A PostCSS theme engine (`themeSet.pack()`) assembles one CSS string via a plugin chain (scaffold sizing, pagination, printable `@page`, `:root` rewrites, container queries, advanced backgrounds, SVG backdrop, `@import`). Output is static HTML plus inlined CSS with no hydration. Inline-SVG mode wraps each `<section>` in `<svg><foreignObject>` for CSS-only pixel-perfect scaling (it needs `marpit-svg-polyfill` on WebKit).

---

# PART II: Deep-Dive Findings

Implementation-level detail that determines build difficulty, plus the sharp edges each project has accumulated. File references included for verification.

## reveal.js

**Layout helper classes** (`css/layout.scss`, `js/controllers/slidecontent.js`), a genuinely useful primitive set:
- `.r-stack`: CSS Grid overlay where all children share one cell (`grid-area:1/1`), the canonical way to cross-fade layered elements with fragments.
- `.r-hstack` / `.r-vstack`: centered flex row/column; child media get `min-width/height:0; object-fit:contain` to shrink correctly.
- `.r-fit-text`: shrink-to-fit text via fitty (`minSize:24`, `maxSize:height*0.8`), applied after the slide is measurable.
- `.r-stretch`: JS-computed sizing (`layoutSlideContents()`) that fills remaining vertical space after siblings, preserving media aspect ratio. Direct `section` children only.
- Plus Tailwind-named utilities (`.items-*`, `.justify-*`) meant to pair with the stacks. (`.r-frame` is a theme class, not layout.)

**Auto-Animate matcher** (`js/controllers/autoanimate.js`): a FLIP technique where the `to` element is transformed to start at the `from` element's box, then transitions to `transform:none` (deltas divided by deck scale, rounded to 3 decimals to avoid blur). Matching runs in priority order: `[data-id]`, then text nodes `h1–h6,p,li` by textContent, then media by `src`, then `pre` by textContent. Text uses `{scale:false}` (style props transition, not scale). Line-level code animation matches `.hljs-ln-code` / `.hljs-ln-numbers`, so it requires highlight.js line-number markup. Overrides via `data-auto-animate-{easing,duration,delay}` (which inherit from parent targets); `data-auto-animate-restart` breaks the chain; `autoAnimateMatcher` allows a custom pairing function. The animatable style whitelist is fixed (opacity, color, bg-color, padding, font-size, line-height, letter-spacing, border-*, outline*).

**State and slide attributes**: `data-state` tokens are both added as viewport classes and dispatched as custom events of that exact name (the documented per-slide reaction hook). `data-visibility="hidden"` removes the section from the DOM at setup; `="uncounted"` excludes it from counts/numbers. `data-autoslide` resolves fragment, then slide, then stack, then global, and auto-extends to media duration for `[data-autoplay]` media on fragment-less slides.

**Keyboard** (`js/controllers/keyboard.js`): an extensive default map (N/Space/PgDn next; P/Shift+Space prev; 2D arrows H/J/K/L; Alt+arrow skips fragments; Shift+arrow/Home/End jump to first/last; B/V/./; black-screen incl. Logitech presenter codes; F fullscreen; A autoslide; G jump-to-slide; Esc/O overview; ?/F1 help). It still uses the deprecated `event.keyCode` throughout, which is brittle for non-US layouts (an i18n liability).

**`@revealjs/react`** (`react/`): components `Deck/Slide/Stack/Markdown/Fragment/Code` plus a `useReveal()` hook. It is StrictMode-hardened (a deferred teardown guard); `config` is shallow-compared so `configure()` runs only on real change; a full `sync()` runs only when the nested-`<section>` structure signature changes (a WeakMap of ids); `Slide` uses `syncSlide()` for local updates. `Markdown` reimplements the marked + `.slide:`/`.element:` conventions rather than reusing the plugin. It has its own Vitest suite.

**Accessibility** (`js/reveal.js`, `js/controllers/focus.js`, themes): `role="application"` on the wrapper; a visually-hidden `aria-live="polite"` status region announces slide text on navigation; off-screen slides/elements get `aria-hidden` toggled; control arrows are real labeled `<button>`s; `focus.js` scopes keyboard capture for embedded decks; two high-contrast themes (`black-contrast`, `white-contrast`). The gap: there is zero `prefers-reduced-motion`, `prefers-contrast`, or `prefers-color-scheme` handling anywhere, so motion is never reduced for users who ask for it, and dark/contrast is manual.

**Testing/CI**: QUnit run headless via Puppeteer against a Vite dev server (`scripts/test.js`); broad integration-style `test/*.html` suites (navigation, markdown, state, grid nav, iframes, pdf, scroll, plugins, multi-instance, mathjax4); GitHub Actions on Node 20/22 plus codespell. The React package is tested separately with Vitest.

**Licensing / business model**: MIT, copyright Hakim El Hattab. Funding is GitHub Sponsors (`hakimel`) only. The README prominently funnels to Slides.com ("made by the same people") plus a paid video course, so the model is OSS-as-funnel for a hosted SaaS editor. Fonts are bundled locally (no Google Fonts CDN dependency).

**Gotchas**: `showPreview` is deprecated in favor of `showIframeLightbox`; auto-animate bounding-box measurement is documented to be subtly inconsistent under `center`+zoom; backgrounds default to `pointer-events:none` (need `data-background-interactive`); PDF print duplicates slides with `@page` and fudge factors (`pdfPageHeightOffset:-1`, `pdfSeparateFragments`).

## Slidev

**Full builtin component library** (`packages/client/builtin/`, ~32 files): `Toc`/`TocList` (with `mode: all|onlyCurrentTree|onlySiblings`), `Link`, `SlideCurrentNo`/`SlidesTotal`, `Arrow` (with an invisible hit-line for editing), `AutoFitText` (fitty + `document.fonts.ready` + ResizeObserver), `Transform`, `Tweet`/`Youtube`/`BlueSky` embeds, `SlidevVideo` (click/route-aware, print-poster support), `RenderWhen` (`context: main|visible|print|...` with a `#fallback` slot), `LightOrDark`, `CodeGroup`/`CodeBlockWrapper` (tabs, `~icon~` titles), `KaTexBlockWrapper` (per-line clicks), engine hosts (`Monaco`/`Mermaid`/`PlantUml`/`ShikiMagicMove`), and the click/drag components. (`PoweredBySlidev` exists but is auto-injected nowhere.)

**Animation directives beyond v-click**:
- `v-mark`: rough-notation (a Slidev fork) with type/color/`.delay`/`.op` modifiers; the value can be a click number or an options object.
- `v-motion`: wraps `@vueuse/motion` with `slidev-initial/enter/leave` variants plus click-triggered `:click-N` / range variants.
- `v-drag`: draggable/resizable/rotatable (`pos=[x,y,w,h,rotate]`) from a directive, prop, or frontmatter `dragPos`. Persistence writes back into the `.md` via debounced regex replacement, dev+editor only (a no-op in builds); it is ambiguous with duplicate tags and needs an explicit `id` when the source cannot be matched.

**Reactive global context** (`context.ts`): ten members, `$slidev`, `$nav`, `$clicksContext`, `$clicks`, `$page`, `$route`, `$renderContext` (`none|slide|overview|presenter|previewNext`), `$frontmatter`, `$scale`, `$zoom`. `$nav` is a large surface (total, currentPage, clicks/clicksTotal, go/next/prev/goFirst/goLast, tocTree, enterPresenter, openInEditor, isPresenter/isPrintMode/isEmbedded, and more). Two quirks: injection keys are deliberately string literals for HMR stability, and the frontmatter key is misspelled `'$$slidev-fontmatter'` (harmless).

**Automatic click counting** (`composables/useClicks.ts`), the standout design: each directive registers a `delta` and a `max`; `currentOffset = sum(deltas)`, `total = max(maxes)`, both reactive. Authors almost never specify totals. `clicksStart` shifts the start; route meta can override.

**Config surface** (additional headmatter): `titleTemplate`, `addons[]`, `codeCopy`, `magicMoveCopy`, `twoslash`, `highlighter:'shiki'` (Prism removed), `record`, `remote` (presenter password), `browserExporter`, `editor`, `duration`+`timer`, `magicMoveDuration`, `clickAnimation`, `preloadImages`, `monacoTypesSource`/additional/ignore packages, `notesAutoRuby`, `plantUmlServer`, `drawings` (persist dir `.slidev/drawings`), `fonts` (below). Per-slide: `clicksStart`, `level`, `routeAlias`, `zoom`, `dragPos`, `hide`, `hideInToc`, `preload`. `mdc` was renamed to `comark`. Compile-time feature flags (`__SLIDEV_FEATURE_*`) dead-code-eliminate whole subsystems (drawings, editor, record, presenter, print, wake-lock, browser exporter) from static builds.

**Fonts**: the `fonts:` headmatter auto-builds a Google Fonts (or coollabs mirror, for regions blocking Google) stylesheet from `sans`/`serif`/`mono`, `weights`, `italic`; names in `local` are excluded. A low-friction touch.

**Export/build**: `export --format pdf|png|pptx|md`, `--range`, `--dark`, `--with-clicks`, `--with-toc` (pdf-lib outline), `--per-slide` (which breaks cross-slide links and the PDF TOC), `--scale`, `--omit-background`, `--executable-path`, `--wait`/`--wait-until`. `export-notes` is separate. `build` produces a pure SPA (not SSG); it copies `index.html` to `404.html`, writes `_redirects`, and if `seoMeta.ogImage:'auto'` it screenshots slide 1 for the social card; `--download` bakes a PDF. Clicks in a built SPA are driven solely by the `?clicks=` query param; there are no per-click static pages.

**Accessibility / i18n / RTL**: all weak. There is no i18n infrastructure (hardcoded English UI); RTL is only a few margin flips in `layouts-base.css` with no auto-detection; only three client files use `aria-*`/`role`.

**Testing/CI**: Vitest units (parser, utils, an API-snapshot test to catch public-API drift, per-syntax tests); shallow Cypress E2E (smoke/basic/base-path/presenter-resizer only, no export/drawing/Monaco/click E2E); Playwright is a runtime dependency for export, not tests. CI runs on ubuntu/windows/macos; the Cypress job needs a lockfile hack.

**Licensing / funding**: MIT, copyright Anthony Fu; funding is GitHub Sponsors (`antfu`). There is no forced watermark: "Powered by Slidev" appears only in an opt-in info dialog (`configs.info`), and the download button appears only when `configs.download` is set. It depends on antfu forks (`@slidev/rough-notation`, `markdown-exit`), a small supply-chain surface. Vue lock-in is deep: there is no React/Svelte path.

## Marp

**Presenter-notes model, confirmed**: every non-directive, non-magic HTML comment becomes a presenter note, collected per page as `string[][]` (the opposite of Slidev's last-comment rule). Notes flow to the bespoke presenter view, `--notes` text export, `--pdf-notes` (PDF annotations), and PPTX speaker notes (`slide.addNotes`). Magic comments (`prettier-ignore`, `markdownlint-*`, `remark-lint`) are exempted.

**Fragments, a narrow markup-sensitive trigger** (`marpit/src/markdown/fragment.js`): incremental reveals fire only for unordered lists using the `*` bullet or ordered lists using the `1)` paren form. `- item` and `1. item` do not fragment. Each item gets `data-marpit-fragment="n"`. That is the entire authoring surface: no comment syntax, no per-element opt-in. The bare (printable) template does not implement fragments at all; only bespoke honors them.

**CommonMark strictness** (defaults): Marpit uses the CommonMark preset (tables/strikethrough off, `breaks`/`linkify`/`typographer` off, raw HTML passthrough). Marp-core deliberately loosens: `breaks:true`, `linkify:true` (no fuzzy), enables tables and strikethrough, HTML on but allowlist-filtered via `xss`, typographer opt-in. Task lists are off at both layers. So GFM behavior depends on which layer you use.

**Security / local files**: normally marp-cli renders via `setContent` on a `data:` URL (no `file://` origin, so Chromium blocks local reads). `--allow-local-files` writes a temp `.html` and navigates to its `file://` URI, unlocking local access; it is explicitly "NOT SECURE" and always warns. `--no-sandbox` is auto-added when root/container/WSL. `MARP_USER` in the Docker image drops root via `gosu`. There is a rich env-var surface (`CHROME_PATH`, `CHROME_NO_SANDBOX`, `PUPPETEER_TIMEOUT`, `SOFFICE_PATH`, and more).

**CLI depth**: `-I/--input-dir`, `-c/--config-file`, `-P/--parallel` (default 5) / `--no-parallel`, `--stdin`/`--no-stdin`, `--pptx-editable` (needs LibreOffice), `--image-scale`, `--jpeg-quality`, `--browser` plus `--browser-protocol cdp|webdriver-bidi` (Firefox export is BiDi-only, a genuine second automation path) plus `--browser-timeout`, a metadata group (`--title/--description/--author/--keywords/--url/--og-image`), `--pdf-notes`, `--pdf-outlines.pages/.headings`. Config via cosmiconfig (`marp.config.{js,mjs,cjs,ts}`, `.marprc*`, `package.json#marp`). The standalone binary cannot load ESM config/engines (CJS only).

**VS Code extension**: it workspace-trust-gates exactly `markdown.marp.html`/`enableHtml`/`themes`. It injects into VS Code's Markdown preview by monkey-patching `md.parse`/`renderer.render` and reusing VS Code's image/link rules (so webview CSP/resource rewriting keeps working). It ships live overflow diagnostics plus a linter with quick-fixes (unknown-theme, unknown-size, deprecated-dollar-prefix, math-directive rules). It is a web extension (runs on vscode.dev/github.dev) with an Express workspace-proxy bridging local files over http, and it registers a Language Model tool `export_marp` for Copilot/agent mode.

**Embeddability**: `@marp-team/marp-core/browser` exports `browser(target)` (returning `{cleanup, update}`) that runs the auto-scaling custom elements plus the WebKit SVG polyfill observer. The `script` option: `true`/inline (default) injects the bundled script; `{source:'cdn'}` injects a jsDelivr `<script>`; `false` injects nothing (the host calls `browser()` itself). It supports `{nonce}` for CSP.

**Pagination**: `skip` (no increment, no number, excluded from total) vs `hold` (no increment, but shows the held number); pure CSS `section::after` counters.

**Accessibility / i18n / RTL**: `lang` is a directive/option applied per `<section>` (not the document root). There is no first-class RTL, only raw `dir` (allowlisted to rtl/ltr/auto). The Core HTML allowlist is a11y-minded (semantic elements, `alt`, `lang`/`dir`/`title`, blocks `javascript:`), but static output has no ARIA/role/live-region scaffolding, and bespoke has minimal ARIA.

**Testing/CI/licensing**: all four repos enforce Jest 95% line coverage; CI is CircleCI plus GitHub Actions (plus Windows and Docker-image jobs for the CLI). All MIT, copyright "Marp team"; no funding field is wired into any repo. The default math engine is MathJax, not KaTeX.

**Gotchas**: bespoke is not printable (`printable=false`, due to a Chrome 85 background-image bug), so PDF uses the bare template; Snap Chromium cannot reach `/tmp`; there are WebDriver BiDi viewport quirks; transition code disables keyframe vars to dodge a Chrome jank bug.

---

# PART III: Cross-Cutting Observations

## Where all three fall short

The deep pass found the same two gaps in all three mature, popular projects:

1. **Accessibility.** reveal.js has a live region and ARIA toggling but no `prefers-reduced-motion`, `prefers-contrast`, or `prefers-color-scheme` handling anywhere. Slidev is weak (three files touch ARIA; hardcoded English). Marp's static output has no ARIA/role/live-region model at all.
2. **Internationalization / RTL.** None of the three does RTL or UI localization well. reveal's `keyCode` keyboard is actively hostile to non-US layouts.

Both are unglamorous but real, and both are hard to retrofit, which is why the incumbents have not.

## Business-model signals

- **reveal.js**: OSS as a funnel into the commercial Slides.com editor plus a paid course. The library is deliberately stable; the money is elsewhere.
- **Slidev**: pure sponsor-funded OSS (antfu). No forced watermark, no upsell. Growth via developer love and the Vue ecosystem.
- **Marp**: a pure OSS org with no funding wired in at all. Maximally neutral and embeddable; the value is a clean engine that other tools build on.

---

# PART IV: Further Reading & the Wider Landscape

External references worth keeping on hand. This project's deep dive covered only the three incumbents (reveal.js, Slidev, Marp); these show how a broader field looks, how a real adoption decision played out, and where a specific tool has ideas worth borrowing.

## "Which slide library should I use?" (tonai.github.io)

<https://tonai.github.io/blog/posts/slide-libraries/>

A practitioner's write-up of choosing a slides tool for an organization. It evaluates **11 tools**: Pandoc, remark, reveal-md, MDX Deck, vite-plugin-mdx, Spectacle, Fusuma, MDXP, Marp, reveal.js, and Slidev.

- **Criteria** (required): PDF export, HTML presentation, simplicity, presenter mode with notes, customization, extensibility, table of contents, syntax highlighting, theming, maintenance status, docs quality. (Optional): dev mode with live reload, math, config overrides, diagrams.
- **Shortlist**: Fusuma, reveal.js, Slidev.
- **Choice**: Slidev, despite being the youngest. The one gap the author hit (a missing table of contents) they closed themselves via an accepted upstream PR, and the maintainer's responsiveness reinforced the pick.
- **Relevance to `emil.js`**: the required-feature checklist is a good real-world "table stakes" list, and TOC being the one thing missing from Slidev at the time is a useful signal about what authors actually reach for.

## Curated registry of HTML/CSS/JS presentation frameworks (dainiak.com)

<https://www.dainiak.com/lists/slideshow-frameworks.html>

A community-maintained, searchable directory (DataTables-based, GitHub-contributable) of web-native presentation frameworks, with columns for framework, live demo, source, last-updated date, rating, and description. Useful as a breadth survey well beyond the big three: a quick way to scan the long tail of projects and spot which are still maintained. (The table is rendered client-side, so it needs a real browser to read the full entry list.)

## "Slidev vs Marp vs reveal.js: code-first presentations" (pkgpulse.com, 2026)

<https://www.pkgpulse.com/guides/slidev-vs-marp-vs-revealjs-code-first-presentations-2026>

A 2026 decision guide comparing the same three incumbents, framed for **code-first / developer** presentations. Useful as a recent, outcome-oriented cross-check on this project's own deep dive.

- **Criteria**: authoring model (Markdown-first vs HTML), export (PDF/PPTX/web), code-demo features (highlighting, interactivity), team collaboration (learning curve, non-developer editing), and long-term maintenance/operational cost.
- **Recommendations**: Slidev for code-centric conference talks (Vue components for interactive examples, step-by-step code highlighting); Marp for portable Markdown docs needing reliable PDF/PPTX with minimal complexity ("cheapest to operate"); reveal.js when maximum control over structure/behavior is clearly needed.
- **Key framing**: start the decision from **output format and maintenance model, not raw feature count**, emphasizing "workflow survival" (code reviews, exports, team handoffs) over capability checklists. Version snapshot (May 2026): Slidev 52.15.2, Marp 4.4.0, reveal.js 6.0.1.
- **Relevance to `emil.js`**: the "output format + maintenance first, features second" lens matches this project's static-first, export-fidelity bets (DESIGN 5.2), and the developer/code-demo axis is a concrete use case to keep the code-highlighting and interactivity story honest against. Marp being "cheapest to operate" reinforces the minimal-core / low-runtime direction (DESIGN 5.9).

## nodeppt (nodeppt.js.org)

<https://nodeppt.js.org/>

A Markdown-authored web presentation library (by 三水清). Not one of the incumbents, but worth keeping on hand as a **source of good ideas**, particularly in its authoring ergonomics and class vocabulary.

- **Class-based styling vocabulary.** Styling is driven by intuitive, greppable CSS classes rather than hand-written rules: text treatments (`.text-landing`, `.text-data`), background buckets (`.bg-primary`, `.bg-blue`), image backgrounds, sizing helpers, and pre-built components (cards, galleries, flexblocks). This is close in spirit to the class/variant model `emil.js` is pursuing (DESIGN 5.6), and its naming conventions are a useful reference for a "select from the vocabulary, don't write raw CSS" baseline.
- **Clean-markup philosophy.** Explicitly aims for minimal class nesting and content-over-scaffolding markup, the same minimal-DOM styling contract goal in DESIGN 5.4.
- **Batteries via plugins.** Built-in ECharts (data viz), Mermaid (diagrams), and KaTeX (math), a concrete point of comparison for the core-vs-extension line (DESIGN 5.9).
- **Animation via animate.css** (fadeIn, bounceIn, slideInUp, etc.) with autoplay, and the usual navigation/overview/speaker-notes/fullscreen set.
- **Relevance to `emil.js`**: the strongest takeaway is the position-and-component class vocabulary and its naming, a real-world example of the class-driven authoring layer done for approachability; secondary is its plugin-bundled feature set as a batteries-included counterpoint to the minimal-core direction.

---

*See `DESIGN-emil-js.md` for what these findings imply for the design of `emil.js`.*
