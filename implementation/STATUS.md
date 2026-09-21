# Build status

Where the `emil.js` build stands. Update this as stages land.

## Done (merged to `main`, CI green)

| Stage | Scope | Packages |
|---|---|---|
| 0 | Contract + static-first core | `@emiljs/contract`, `@emiljs/core`, `examples/reference-deck` + Playwright gates |
| 1 | Deck runtime + CLI | `@emiljs/runtime`, `@emiljs/cli` |
| 2 | Token cascade + class vocabulary | `@emiljs/themes` (+ `@emiljs/core`/`@emiljs/contract`/`@emiljs/cli` wiring) |
| 2b | `variant` mechanism (list-valued; `layout` folded in) | `@emiljs/contract`, `@emiljs/core`, `@emiljs/themes`, `examples/reference-deck` |
| 3 | Export fidelity + self-contained (self-contained, PDF/PNG/PPTX, social cards) | `@emiljs/cli` (+ `@emiljs/contract` `ogImage` key) |
| 4 | React renderer (static parity, behavior/a11y parity, live-edit reconciliation) | `@emiljs/react` (new); `@emiljs/core` (shared `render.ts`); `@emiljs/runtime` (DOM-free `nav.ts` + shared primitives); `@emiljs/contract` (normalizer style canonicalization) |

- **Stage 0:** `md → static HTML` renders content and prints statically (scroll navigation is CSS scroll-snap; stepping between slides is the runtime JS enhancement); fixed-aspect bounding box; three render modes off one DOM; axe-clean; print is one-slide-per-page at the deck aspect ratio.
- **Stage 1:** `md → deck` as pure progressive enhancement (windowing, `KeyboardEvent.key` nav, fragments, transitions, media horizon, WCAG-2.2.2 timed autoplay). `enhance()`/`destroy()` restores the byte-exact static artifact; the runtime bundle carries no core code. `emiljs build` (deck-enabled static output) and `emiljs dev` (Vite server + HMR that swaps the deck without a full reload).
- **Stage 2:** the token cascade exposed as the per-slide/document `style:` key (emitted as `--emiljs-*` inline declarations, cascading natively over `base.css` + theme CSS via the CSS-native cascade, not a JavaScript engine); the bundled, theme-independent class vocabulary (location grid, edge-clipping, image-fit helpers, correct because of the fixed bounding box); the SCSS↔YAML↔CSS-var 1:1 bridge (`$emiljs-<stem>` ↔ `<stem>` ↔ `--emiljs-<stem>`) with a divergence-lint CI gate; generated theme-aware JSON Schema (`classes` + `tokens` `$defs`) driving frontmatter autocomplete; three bundled themes (`default`, `dark`, `editorial`); and CLI/dev-server wiring that resolves `theme:` (bundled name, local `.scss`/`.css` path, or npm package — plus lists for layering) and injects the compiled CSS after `base.css`, with HMR re-emit and `aspect` threaded to screen + print `@page`.
- **Stage 2b:** `variant` is now a first-class, list-valued per-slide styling axis, and `layout` is **folded into it** (the `layout` key, `data-layout`, and the schema's `$defs/layouts` are removed). `variant` is authored as a string or list (mirroring `class`), normalized + merged through the `defaults` cascade, and emitted as a single space-separated `data-variant`. The library bundles **no** variant vocabulary: `data-variant` is a styling hook whose meaning the active theme supplies (`[data-variant~="…"]`); the schema generator constrains `variant` to a theme's declared names only when it declares them, otherwise leaves it open. The reference deck proves the mechanism through its own author theme (a `focus` variant recoloring + centering + enlarging its slide), including that a per-slide `style:` override beats a variant and that an unstyled variant is a visual no-op.
- **Stage 3:** the author-side export surface. `--self-contained` emits one portable `.html` (CSS/runtime/assets inlined; per-asset opt-out + size threshold, over-limit assets left external and reported). The exporters snapshot the same contract artifact through a `BrowserDriver` seam — **bring-your-own-browser** in the shipped CLI (`puppeteer-core`, no bundled Chromium, actionable error when none is found), Playwright for dev/CI/tests only (never in the published package). PDF is the print path (one slide = one page, `preferCSSPageSize`); PNG snapshots the fixed box per slide; **PPTX is coordinate mapping** (the 1280px canvas → EMU at the exact 9525 EMU/px, block-level text→text shapes and images→picture shapes, never one image per slide); `ogImage` (frontmatter/flag) renders a 1200×630 social card from a slide and links it in the head (browser import stays lazy so a plain `build` needs none). PPTX ships at the editability **floor**; fidelity beyond block-level (inline runs, CSS effects, tables/SVG/code, non-16:9) is deferred and tracked in [#40](https://github.com/EmilHvitfeldt/emil.js/issues/40).

All stages' exit gates are enforced in CI (the `gates` job).

## Stage 4 — React renderer (done)

| Milestone | Scope | Packages |
|---|---|---|
| M4.a | Static render parity + SSR/SSG | `@emiljs/react` (new); `@emiljs/core` (shared `render.ts`); `@emiljs/contract` (normalizer style canonicalization) |
| M4.b | Behavior + a11y parity via shared logic | `@emiljs/react` (deck-mode controller + `useEmilDeck`); `@emiljs/runtime` (extracted DOM-free `nav.ts` + shared-primitive exports) |
| M4.c | Live-edit reconciliation | `@emiljs/react` (`onChange` + structural `editSlide`) |

- **M4.a:** the official `@emiljs/react` renderer (`Deck`/`Slide`) produces the **identical contract DOM** as the vanilla emitter, proven by running the shared `@emiljs/contract` conformance oracle over `renderToStaticMarkup(<Deck/>)` for every fixture in every mode (40 assertions). Parsing and Markdown rendering are shared with `@emiljs/core` (only structural emission is React-native; the slide body reuses core's one CommonMark render via `dangerouslySetInnerHTML`), so the two renderers cannot drift. Enabling this required extracting core's structural mapping into `@emiljs/core/render.ts` (a single source of truth both renderers consume; `emit.ts` output stays byte-identical) and canonicalizing `style` attribute values in the contract normalizer (declaration spacing/order), so the string emitter's `--slide-bg: red` and React's style-object `--slide-bg:red` compare equal. Server-rendering to a string doubles as the SSR/SSG story (react.md §6).
- **M4.b:** deck-mode behavior + a11y parity. The **DOM-free navigation state machine** was extracted from `@emiljs/runtime`'s `Deck` into `nav.ts` (`go`/`next`/`prev`/`nextStep`/`prevStep` as pure `{index, step}` transitions); the vanilla `Deck` now delegates its state transitions to it (behavior unchanged, all runtime tests green). `@emiljs/runtime` additionally exposes its DOM helpers, stylesheet, and timer (`injectStyle`, `applyFragmentStep`, `activateMedia`, `mediaHorizon`, `AutoTimer`, `resolveKey`, …) so React drives the **same** logic rather than reimplementing it. React's `useDeckController` is the declarative parallel to the imperative `Deck` class: same nav machine, same DOM helpers applied over a container ref (slide bodies are injected HTML), plus `useEmilDeck()` for the context. `Slide` is memoized so navigation re-renders no slide subtree (which also sets up M4.c). Behavior parity mirrors the runtime deck suite against the React deck (nav/clamp/loop, `KeyboardEvent.key`, fragment stepping, media horizon, live-region announce); reduced motion stays CSS-gated; teardown restores the byte-exact static artifact and is verified under StrictMode's double-invoke.
- **M4.c:** live-edit reconciliation. The deck is held as state seeded from `source` and re-seeded only when the `source` prop identity changes. `editSlide(index, source)` (exposed via `useEmilDeck()`) applies a **structural** update: a new `slides` array in which only the edited slide is a new object, so the memoized `Slide`s keep referential identity and React reconciles **only the edited slide's subtree** in place (no sibling remount). `onChange` surfaces the updated `Deck`, which round-trips through `@emiljs/core.serialize` (`serialize∘parse` idempotent), feeding the Stage 7 editor's write-back path (DESIGN 5.8). A `children` slot renders editor UI inside the deck context but outside the `.emiljs` container, keeping the contract DOM minimal. Subtree isolation is proven by stamping a sentinel on an unedited slide's DOM node and asserting it survives an edit elsewhere.

## Stage 7 — Direct manipulation (in progress, pulled forward)

| Milestone | Scope | Status |
|---|---|---|
| M7.a | Slide-level selection + property edits | Done (`@emiljs/editor`'s `SlidePropertyEditor`, #104) |
| Prereq A | Element anchor scheme (contract + core) | Done (SPEC A12, `data-emiljs-anchor`) |
| M7.c | In-place text editing | Done (`@emiljs/editor`'s `BlockTextEditor`) |
| Prereq B | Canvas-unit position/size model (contract + core + themes) | Next |
| M7.b | Drag/resize | Blocked on Prereq B |

- **M7.a (done, #104):** the new `@emiljs/editor` package ships `SlidePropertyEditor`, which selects a slide by its stable `s{n}` id and edits `class`/`variant`/`background` via a new `@emiljs/react` seam, `editSlideConfig(index, patch)` — it merges the patch into the slide's authored frontmatter and re-resolves the whole deck through `serialize`/`parse`, so the cascade re-runs exactly as a fresh parse would. Building this surfaced and fixed a real `@emiljs/core` bug: `serialize` could emit text `parse` would misread when the document has no frontmatter and slide 1 has its own (the leading fence was positionally ambiguous); `serialize` now emits an explicit empty document fence to disambiguate.
- **Prereq A (done):** contract SPEC A12 adds `data-emiljs-anchor`, a positional id (`b0`, `b1`, …) on each top-level block element in a slide's rendered content, computed from markdown-it's block tokens (raw HTML blocks are excluded — they render verbatim, with no element to attach an attribute to). `@emiljs/core.parse` attaches the identical computation to each `Slide` as `blocks` (anchor + source line range) via the new `blockAnchors` export, so the DOM and the parsed model agree on the same ids for the same source. Both renderers pick this up for free through the shared `renderMarkdown`. Conformance fixtures regenerated to include the attribute.
- **M7.c (done):** `BlockTextEditor` renders one text field per block anchor and writes an edit back by splicing the block's source line range (via new `blockText`/`replaceBlockText` helpers) and handing the spliced source to the existing `editSlide` body write-back (M4.c) — no new write-back path was needed below the whole-slide body, since Prereq A's line ranges are all a text edit needs.

Stages 0–4 are complete. Stage 5 (Quarto format) was started (the Quarto → emil.js shim, #73) and is now paused: `@emiljs/editor` (Stage 7) depends only on `@emiljs/react` (done), `@emiljs/core`, `@emiljs/themes`, and `@emiljs/contract` per the ROADMAP §3 dependency graph, not on the Quarto extension or the converters, so there's no dependency reason to finish 5/6 first. Stage 5 resumes when convenient.

Deferred/parked (not blocking): the PPTX-fidelity work in [#40](https://github.com/EmilHvitfeldt/emil.js/issues/40), the PPTX-package boundary open question (ROADMAP §6, kept in-CLI for now), and the two Stage 2b variant questions in [#28](https://github.com/EmilHvitfeldt/emil.js/issues/28). See `ROADMAP.md` for stage details (5: Quarto format, paused; 6: converters; 7: direct-manipulation editor on the React renderer, now next; 8: AI skills).

## Loose ends (none blocking)

- **`data-src` not emitted by core** — the runtime media-horizon logic is implemented + tested, but `@emiljs/core` doesn't emit deferred-media markers yet (contract addition + emitter + fixture).
- **Deferred runtime niceties** — `:target`/hash deep-linking, `Escape`/`f` key actions, `loading`/`decoding` hints + preload queue.
- **Fragment Markdown sugar** — Stage 0 fragments arrive via raw HTML; a Markdown shorthand is still to be designed.
- **Core-surface line (DESIGN §5.9)** — end-of-Stage-1 bundle review to decide whether presenter/timed become separate packages (modules already isolated; not yet measured).
- **`@emiljs/contract` publishing** — unpublished; publish when v0 stabilizes.

## References

- Conventions & gotchas: `implementation/CONVENTIONS.md`
- Sequencing: `implementation/ROADMAP.md`; per-package specs: `implementation/packages/*.md`
- Contract spec: `packages/contract/SPEC.md`; design rationale: `DESIGN-emil-js.md`
