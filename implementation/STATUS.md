# Build status

Where the `emil.js` build stands. Update this as stages land.

## Done (merged to `main`, CI green)

| Stage | Scope | Packages |
|---|---|---|
| 0 | Contract + static-first core | `@emiljs/contract`, `@emiljs/core`, `examples/reference-deck` + Playwright gates |
| 1 | Deck runtime + CLI | `@emiljs/runtime`, `@emiljs/cli` |

- **Stage 0:** `md → static HTML` renders, scroll-navigates, and prints with zero JS; fixed-aspect bounding box; three render modes off one DOM; axe-clean; print is one-slide-per-page at the deck aspect ratio.
- **Stage 1:** `md → deck` as pure progressive enhancement (windowing, `KeyboardEvent.key` nav, fragments, transitions, media horizon, WCAG-2.2.2 timed autoplay). `enhance()`/`destroy()` restores the byte-exact static artifact; the runtime bundle carries no core code. `emiljs build` (deck-enabled static output) and `emiljs dev` (Vite server + HMR that swaps the deck without a full reload).

Both stages' exit gates are enforced in CI (the `gates` job).

## Next: Stage 2 — `@emiljs/themes` (not started)

The hierarchical token cascade, bundled themes, variant/layout vocabulary, and the SCSS↔YAML↔CSS-var bridge (DESIGN §5.6, ROADMAP Stage 2). It's what makes the currently-unstyled bits render: the `variant: inverse` slide becoming a real dark treatment, and background-coordinated (readable) text colors. Gate: one SCSS var name and one YAML key resolve to one CSS custom property; per-slide `variant`/`class` overrides land via the cascade with no raw CSS; schema-driven autocomplete validates a sample deck.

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
