# Build status

Where the `emil.js` build stands. Update this as stages land.

## Done (merged to `main`, CI green)

| Stage | Scope | Packages |
|---|---|---|
| 0 | Contract + static-first core | `@emiljs/contract`, `@emiljs/core`, `examples/reference-deck` + Playwright gates |
| 1 | Deck runtime + CLI | `@emiljs/runtime`, `@emiljs/cli` |
| 2 | Token cascade + class vocabulary | `@emiljs/themes` (+ `@emiljs/core`/`@emiljs/contract`/`@emiljs/cli` wiring) |

- **Stage 0:** `md → static HTML` renders, scroll-navigates, and prints with zero JS; fixed-aspect bounding box; three render modes off one DOM; axe-clean; print is one-slide-per-page at the deck aspect ratio.
- **Stage 1:** `md → deck` as pure progressive enhancement (windowing, `KeyboardEvent.key` nav, fragments, transitions, media horizon, WCAG-2.2.2 timed autoplay). `enhance()`/`destroy()` restores the byte-exact static artifact; the runtime bundle carries no core code. `emiljs build` (deck-enabled static output) and `emiljs dev` (Vite server + HMR that swaps the deck without a full reload).
- **Stage 2:** the token cascade exposed as the per-slide/document `style:` key (emitted as `--emiljs-*` inline declarations, cascading natively over `base.css` + theme CSS with no JS cascade engine); the bundled, theme-independent class vocabulary (location grid, edge-clipping, image-fit helpers, correct because of the fixed bounding box); the SCSS↔YAML↔CSS-var 1:1 bridge (`$emiljs-<stem>` ↔ `<stem>` ↔ `--emiljs-<stem>`) with a divergence-lint CI gate; generated theme-aware JSON Schema (`classes` + `tokens` `$defs`) driving frontmatter autocomplete; three bundled themes (`default`, `dark`, `editorial`); and CLI/dev-server wiring that resolves `theme:` (bundled name, local `.scss`/`.css` path, or npm package — plus lists for layering) and injects the compiled CSS after `base.css`, with HMR re-emit and `aspect` threaded to screen + print `@page`. **`variant` and `layout` styling are deferred to Stage 2b.**

All three stages' exit gates are enforced in CI (the `gates` job).

## Next: Stage 2b — variant + layout vocabulary (not started)

The deferred half of the theming vocabulary, building on Stage 2's cascade, bridge, schema, and bundled themes with no rework of Stage 2 output (ROADMAP Stage 2b). `data-variant` already emits (Stage 0) but is unstyled; `data-layout` is not emitted yet. Scope: `variant` color-bucket CSS treatments (e.g. `inverse` swapping `--emiljs-bg`/`--emiljs-fg` as a per-slide dark bucket), `layout` emission + `cqw`/`cqh` spatial arrangements (`title`, `section`, `two-column`), and filling the schema generator's `variants`/`layouts` `$defs`. Gate: a per-slide `variant` yields the theme's color treatment with no raw CSS; a named `layout` renders at one exact, size-independent arrangement on screen, print, and export; the schema validates a deck using every variant and layout.

Open decisions carried into 2b: whether `layout` is a distinct `data-layout` key or folds into `class` (ROADMAP §6 recommends distinct, mirroring `variant`), and confirming a per-slide `style` override still wins over a variant's token settings in the cascade.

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
