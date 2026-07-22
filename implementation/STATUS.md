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

- **Stage 0:** `md → static HTML` renders content and prints statically (scroll navigation is CSS scroll-snap; stepping between slides is the runtime JS enhancement); fixed-aspect bounding box; three render modes off one DOM; axe-clean; print is one-slide-per-page at the deck aspect ratio.
- **Stage 1:** `md → deck` as pure progressive enhancement (windowing, `KeyboardEvent.key` nav, fragments, transitions, media horizon, WCAG-2.2.2 timed autoplay). `enhance()`/`destroy()` restores the byte-exact static artifact; the runtime bundle carries no core code. `emiljs build` (deck-enabled static output) and `emiljs dev` (Vite server + HMR that swaps the deck without a full reload).
- **Stage 2:** the token cascade exposed as the per-slide/document `style:` key (emitted as `--emiljs-*` inline declarations, cascading natively over `base.css` + theme CSS via the CSS-native cascade, not a JavaScript engine); the bundled, theme-independent class vocabulary (location grid, edge-clipping, image-fit helpers, correct because of the fixed bounding box); the SCSS↔YAML↔CSS-var 1:1 bridge (`$emiljs-<stem>` ↔ `<stem>` ↔ `--emiljs-<stem>`) with a divergence-lint CI gate; generated theme-aware JSON Schema (`classes` + `tokens` `$defs`) driving frontmatter autocomplete; three bundled themes (`default`, `dark`, `editorial`); and CLI/dev-server wiring that resolves `theme:` (bundled name, local `.scss`/`.css` path, or npm package — plus lists for layering) and injects the compiled CSS after `base.css`, with HMR re-emit and `aspect` threaded to screen + print `@page`.
- **Stage 2b:** `variant` is now a first-class, list-valued per-slide styling axis, and `layout` is **folded into it** (the `layout` key, `data-layout`, and the schema's `$defs/layouts` are removed). `variant` is authored as a string or list (mirroring `class`), normalized + merged through the `defaults` cascade, and emitted as a single space-separated `data-variant`. The library bundles **no** variant vocabulary: `data-variant` is a styling hook whose meaning the active theme supplies (`[data-variant~="…"]`); the schema generator constrains `variant` to a theme's declared names only when it declares them, otherwise leaves it open. The reference deck proves the mechanism through its own author theme (a `focus` variant recoloring + centering + enlarging its slide), including that a per-slide `style:` override beats a variant and that an unstyled variant is a visual no-op.
- **Stage 3:** the author-side export surface. `--self-contained` emits one portable `.html` (CSS/runtime/assets inlined; per-asset opt-out + size threshold, over-limit assets left external and reported). The exporters snapshot the same contract artifact through a `BrowserDriver` seam — **bring-your-own-browser** in the shipped CLI (`puppeteer-core`, no bundled Chromium, actionable error when none is found), Playwright for dev/CI/tests only (never in the published package). PDF is the print path (one slide = one page, `preferCSSPageSize`); PNG snapshots the fixed box per slide; **PPTX is coordinate mapping** (the 1280px canvas → EMU at the exact 9525 EMU/px, block-level text→text shapes and images→picture shapes, never one image per slide); `ogImage` (frontmatter/flag) renders a 1200×630 social card from a slide and links it in the head (browser import stays lazy so a plain `build` needs none). PPTX ships at the editability **floor**; fidelity beyond block-level (inline runs, CSS effects, tables/SVG/code, non-16:9) is deferred and tracked in [#40](https://github.com/EmilHvitfeldt/emil.js/issues/40).

All stages' exit gates are enforced in CI (the `gates` job).

## Next: nothing scheduled

Stage 3 closes the author-side export surface. Deferred/parked (not blocking): the PPTX-fidelity work in [#40](https://github.com/EmilHvitfeldt/emil.js/issues/40), the PPTX-package boundary open question (ROADMAP §6, kept in-CLI for now), and the two Stage 2b variant questions in [#28](https://github.com/EmilHvitfeldt/emil.js/issues/28). See `ROADMAP.md` for the remaining stages.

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
