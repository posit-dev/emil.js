# `@emiljs/core`

The environment-agnostic engine: a preparser, a Markdown parser, an emitter that produces contract HTML, and the baseline static CSS that makes the static artifact render content and print (scroll navigation is CSS scroll-snap; stepping between slides is the runtime JS enhancement). This is the static-first heart of the project (DESIGN 5.2). It has no framework dependency and no viewer-side runtime requirement.

**Design basis:** DESIGN 5.1 (author-side build), 5.2 (static-first, three modes, bounding box), 5.3 (`***`/`---` syntax + preparser), 5.4 (minimal DOM, flat 1D), 3 (principles).

**Depends on:** `@emiljs/contract` (schemas, fixtures, types). **Depended on by:** `@emiljs/cli`, `@emiljs/runtime` (build-time types), `@emiljs/react` (shared parser), `@emiljs/convert` (emitter), `quarto-emiljs` (contract target), `@emiljs/ai` (parser).

## 1. Responsibilities

1. **Preparser** that lifts `---`-fenced YAML blocks out before the Markdown parser runs (DESIGN 5.3), because stock CommonMark/Pandoc will not read mid-document metadata and would mis-parse it as a setext heading. This is why a transform step exists at all (DESIGN 5.1).
2. **Parser** producing a stable, serializable slide structure reused across CLI, React renderer, editor, and AI (the pure-parser-reused pattern from Slidev, RESEARCH; DESIGN 5.1).
3. **Emitter** producing the minimal contract DOM (DESIGN 5.4), in a trusted mode and a sanitizing mode (DESIGN 5.7 trust boundary).
4. **Baseline CSS** implementing the fixed-aspect canvas, the bounding box, and the three render modes with pure CSS (DESIGN 5.2), including `prefers-reduced-motion` / `prefers-color-scheme` defaults (the wedge, DESIGN 1).

The core does **not** own themes (that is `@emiljs/themes`), deck-mode JS (that is `@emiljs/runtime`), or any export beyond emitting HTML+CSS.

## 2. Public API (environment-agnostic)

```ts
// Pure, no Node/DOM assumptions; usable in Node, browser, and the Quarto bundle.
export function preparse(src: string): { document: FrontmatterBlock; slides: RawSlide[] };
export function parse(src: string): Deck;                 // full parse to structure
export function emit(deck: Deck, opts: EmitOptions): EmitResult;  // structure -> contract HTML + CSS refs
export function serialize(deck: Deck): string;            // structure -> Markdown (write-back, DESIGN 5.8)

export interface Deck {
  frontmatter: DocumentConfig;        // document-wide (DESIGN 5.3)
  slides: Slide[];
}
export interface Slide {
  id: string;                         // stable anchor (contract §2)
  config: SlideConfig;                // class[], variant, layout?, token overrides
  content: MarkdownAST;               // author content
  fragments: FragmentRef[];
  background?: BackgroundSpec;
}
export interface EmitOptions {
  mode?: 'scroll' | 'deck' | 'print'; // default 'scroll' (static baseline)
  sanitize?: boolean;                 // trusted (false) vs untrusted allowlist (true), DESIGN 5.7
  runtime?: 'none' | 'enhance';       // whether to reference @emiljs/runtime as enhancement
}
```

`parse` and `serialize` are inverses through the parsed representation, never regex (DESIGN 3, 5.8): this is what the editor and AI skills write back through.

### Folder-deck support

```ts
export const DECK_FILENAME: string;                      // 'deck.md' — the folder-deck convention
export function extractAssetRefs(deck: Deck): string[];   // relative asset paths the deck references
```

A deck can also be authored as a folder (a primary `deck.md` plus sibling asset files) rather than a single flat `.md` file. Core stays fs-free (no Node/browser split): `extractAssetRefs` scans the *parsed* structure (per-slide `background`, `style:` token overrides, each slide's raw Markdown/HTML body — Markdown images, `<img>`/`<video>`/`<audio>` `src`/`href`/`poster`/`srcset`, CSS `url(...)` — and a local `theme:` path) and returns the relative, in-folder paths referenced, excluding anything external (a URL scheme, `//`, root-relative `/`, or a `#` fragment). A `theme:` source only counts when it is local-path-form (`.`/`/`-prefixed or `.scss`/`.css`-suffixed, the same disambiguation `@emiljs/cli`'s `theme.ts` uses); a bundled name or npm package specifier is not a folder-relative path. A caller with actual storage access (the CLI's multi-file build, or an editor's storage adapter) resolves those paths against the deck's folder to read, write, or copy the referenced files; core itself never touches a filesystem.

## 3. Internal architecture

Pipeline, each stage independently testable:

```
source .md
  → preparse   (split on ***, lift --- frontmatter by position)   DESIGN 5.3
  → parseMarkdown (markdown-it, CommonMark preset, raw HTML passthrough)
  → buildDeck  (assign ids, resolve doc→slide config cascade shell)
  → emit       (minimal DOM per contract; scroll/deck/print variant)  DESIGN 5.4
```

Decisions:
- **Markdown engine:** `markdown-it` with the CommonMark preset (matching Marp's baseline strictness, RESEARCH), raw HTML passthrough on (DESIGN 5.7). The `***` split happens in the preparser, before markdown-it, so `***` never reaches it as a thematic break. `h2` (setext and ATX) stays ordinary content (DESIGN 5.3).
- **Frontmatter positional rule:** first block at top of document = document-wide; a `---` fence that is the first thing in a slide's content region = per-slide (DESIGN 5.3). Implemented in `preparse`, not markdown-it.
- **Config cascade shell:** the core resolves the *structural* part of the cascade (document defaults → per-slide) and records token overrides, but does not resolve token *values*: that is the theme's job (DESIGN 5.6). The core emits classes / `data-variant` / token custom-property declarations; `@emiljs/themes` provides the values.
- **Emitter is string-based and DOM-free** so it runs anywhere (Node, browser, Quarto). The React renderer reimplements emission against the same structure and is checked against the same fixtures (DESIGN 5.5).

## 4. Baseline CSS (the static-first substrate)

Ships as `@emiljs/core/dist/base.css`. Pure CSS, no JavaScript dependency. Implements:
- **Fixed-aspect canvas** via `aspect-ratio` + container-query units (`cqw`/`cqh`), centered in the viewport; surrounding space is inert margin (DESIGN 5.2). No transform math, no polyfill.
- **Hard bounding box:** the slide canvas is the outer boundary for all content and backgrounds; overflow clips (DESIGN 5.2, section 3). Container-query units resolve against the canvas so `1cqw` = 1% of the slide.
- **Three modes off one DOM** (DESIGN 5.2):
  - `scroll`: CSS scroll-snap, one slide per snap region (static default).
  - `deck`: one slide shown at a time (the CSS half; stepping is `@emiljs/runtime`).
  - `print`: `@media print`, one slide per page, page box set to the deck aspect ratio (DESIGN 5.2 export fidelity).
- **Wedge defaults:** `@media (prefers-reduced-motion: reduce)` disables transitions/animation; `prefers-color-scheme` and `prefers-contrast` awareness as defaults (DESIGN 1, absent from all incumbents per RESEARCH).
- **Image sizing:** intrinsic by default, not auto-fit-to-contain (DESIGN 5.6); fit behavior is opt-in via theme classes.

The CSS custom-property names it declares are the token vocabulary `@emiljs/themes` fills (the SCSS↔YAML↔CSS-var bridge, DESIGN 5.2/5.6). The core defines the property *names*; the theme supplies *values*.

## 5. Core-surface stance (DESIGN 5.9)

The core is the minimal base: canvas model, bounding box, three modes, emitter, parser, token-property substrate. It does **not** bundle fragments-stepping, transitions, math, or highlighting logic. Fragments are emitted as visible-by-default markup here (DESIGN 5.2); stepping them is runtime. Math/highlighting are emitter *hooks* (a pluggable transform slot) so they can live in separate packages without a contract change. This encodes the "minimal core, opt-in everything else" direction as a revisable default.

## 6. Milestones

### M0.a — Preparser
- [ ] Split on `***`; lift `---` frontmatter by position (doc-wide vs per-slide).
- [ ] Handle the two-block top-of-document case (doc block + slide-1 block, DESIGN 5.3).
- **Acceptance:** the DESIGN 5.3 examples parse to the documented structure; a stock-CommonMark misparse case (setext heading) is provably avoided.

### M0.b — Parser + structure
- [ ] `parse` → `Deck`; assign stable ids per the contract scheme.
- [ ] `serialize` round-trips `parse` losslessly for the fixture set.
- **Acceptance:** `serialize(parse(x))` is stable (idempotent) across all Stage 0 fixtures.

### M0.c — Emitter
- [ ] Emit minimal contract DOM for scroll/deck/print; trusted + sanitizing modes.
- [ ] Pass the `@emiljs/contract` fixture helper.
- **Acceptance:** all contract fixtures green, including negative (no-wrapper-soup) assertions; sanitizing mode strips a known XSS payload while trusted mode passes raw HTML.

### M0.d — Baseline CSS
- [ ] Canvas + bounding box + three modes; reduced-motion / color-scheme defaults.
- **Acceptance:** a reference deck renders and navigates by scroll with JS disabled; prints one-slide-per-page; a background image is clipped to the slide box (not the window) and looks identical at 400px and 4000px wide (DESIGN 5.2); axe-core clean.

## 7. Testing

- Unit: preparser positional rules, parser structure, round-trip serialize.
- Conformance: the `@emiljs/contract` fixture suite (shared oracle with `@emiljs/react`).
- Visual/CSS: the bounding-box invariants (clip, scale-not-reflow) via a headless render at multiple viewport sizes.
- A11y: axe-core on the static artifact is a required CI check (DESIGN 1).

## 8. Open questions

- markdown-it vs a bespoke line-scanner (Slidev-style, RESEARCH) for the parser: start with markdown-it for CommonMark correctness; revisit if the minimal-DOM emitter fights it.
- **Settled (Quarto-parity content-type work, `implementation/CONTENT-TYPES.md`):** the emitter highlighting hook is `setMarkdownHooks({ highlightCode })` in `render.ts` (SPEC A20), delegating to markdown-it's own native `options.highlight`; hook output is not exempt from sanitizing. The matching `renderMath` hook is not yet wired to any token (issue #191) since `$...$`/`$$...$$` delimiter detection doesn't exist yet, and a real math renderer's typical inline-style-heavy output raises its own sanitize-path trust-boundary question (issue #190) that needs resolving first.
