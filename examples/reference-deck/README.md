# Reference deck

The deck the Stage 0 gate runs against. It exercises the whole static-first path and is the fixture the Phase D Playwright gates drive.

## What each slide proves

1. **Title** — a plain slide (document defaults, no per-slide config).
2. **Centered** — a per-slide `class: center` resolves to a class token, and the bundled vocabulary gives it a computed effect (`vocabulary.spec`).
3. **Setext + steps** — a setext `h2` (text underlined with `---`) stays ordinary content because slides break on `***`; the slide above uses ATX (`##`). Steps are marked with `data-step`, fully visible in the static output, and a raw HTML block passes through the trusted path.
4. **Full-bleed background** — a per-slide `background` paints on the slide canvas (`--slide-bg`) and is clipped to the slide box, not the window.

## `variant` is a mechanism, not a bundled vocabulary

The library defines **no** variant names. Core emits `data-variant` from whatever the author writes; what a variant _means_ is supplied entirely by the active theme's CSS (`[data-variant~="…"]`). So under a bundled theme a `focus` slide is a visual no-op (the hook is present, unstyled), while the author theme `themes/brand.css` defines `focus` as a recolor + centered, larger text. Because a variant sets `--emiljs-*` on the `section`, a per-slide `style:` override of the same token still wins (an inline declaration beats the variant rule). `e2e/variant.spec.ts` covers all three with its own inline deck.

## Build

```
pnpm --filter @emiljs-examples/reference-deck build
```

Emits `dist/{scroll,deck,print}.html`, each self-contained (base.css inlined) so it opens over `file://` with no server. Assets are copied to `dist/assets`.

## Gates

```
pnpm --filter @emiljs-examples/reference-deck test:e2e
```

The build produces the Stage 0 mode files (`dist/{scroll,deck,print}.html` from `scripts/build.mjs`), the **CLI-built deck artifact** (`dist/index.html` via `emiljs build`, data-mode=scroll baseline + injected runtime), the single-file `dist-selfcontained/`, and one `dist-<name>/` per canonical reference deck (`deck-<name>.md`: `content-types`, `grammar`, `writing-mode`). Adding a reference deck is just adding the file.

### Where a new test goes

`deck.md` is shared by the cross-cutting gates (axe, print, scale, wedge, deck, self-contained), so do not add a slide to it for one feature. Slide counts there are derived from the parsed deck (`slideCount` in `e2e/support.ts`), not hardcoded. A scenario that proves one mechanism (a theme, a variant, autoplay) declares its own minimal deck inline with `buildFixture({ deck, files? })` from `e2e/fixture.ts`, which builds it with the CLI into a content-hash-keyed folder under `test-results/fixtures/` and returns a `file://` URL. `files` are written beside the deck, so `theme: ./themes/brand.css` resolves as in real use. See `implementation/CONVENTIONS.md` for the full unit vs. e2e vs. reference-deck rule. (`deck-dark.md`, `deck-editorial.md`, `deck-solarized-dark.md`, `deck-solarized-light.md`, `deck-nord.md`, `deck-dracula.md`, `deck-catppuccin-latte.md`, `deck-catppuccin-mocha.md`, `deck-custom.md`, `deck-layered.md` and `deck-autoplay.md` remain only as the docs site's example decks and the CLI export test's fixture; no e2e builds them.)

Runs the Playwright suite in `e2e/` (build first):

Stage 0:

- **axe.spec** — the scroll artifact is axe-core clean (WCAG 2 A/AA).
- **print.spec** — print-to-PDF is one page per slide.
- **scale.spec** — geometry relative to the slide box is identical at 400px and 4000px (uniform scale, no reflow).
- **wedge.spec** — `prefers-reduced-motion` disables smooth scrolling; `prefers-color-scheme: dark` flips the theme tokens.

Stage 1 (deck runtime):

- **deck.spec** — JS-off falls back to the scroll baseline (non-load-bearing); JS-on upgrades to deck mode; keyboard nav (`KeyboardEvent.key`); reduced-motion disables transitions; the enhanced deck is axe-clean.
- **timed.spec** — (inline fixture) autoplay auto-advances with an operable pause control (WCAG 2.2.2); JS-off ignores autoplay.
- **hmr.spec** — `emiljs dev`: a single-slide edit updates the DOM with no full reload.

Stage 2 (themes), each deck declared inline with `buildFixture`:

- **theme-resolution.spec** — the CLI resolves `theme: dark` / `theme: editorial` (bundled), `theme: ./themes/brand.css` (a user-supplied plain-CSS file), and `theme: [dark, ./themes/brand.css]` (a layered/additive list) and injects the CSS after `base.css`. The rendered `--emiljs-bg` (dark, custom) and `--emiljs-font-family` (editorial) differ from the light default; the layered deck proves list order (brand's `bg` wins, the dark base's `font-family` shows through). A `style:` override beats the theme token, and a theme's own CSS sets a content-role token (`--emiljs-quote-color`) with no `style:` involved.
- **variant.spec** — the author theme's `focus` variant recolors + centers + enlarges its slide, a per-slide `style:` override beats the variant, and under a theme that does not style it the same `focus` variant is a visual no-op. The emission and the bundled-themes-style-nothing facts are also unit tests (`packages/core/test/emit.test.ts`, `packages/themes/test/variant-vocabulary.test.ts`).

Grammar of Slides (phases 1-2, `deck-grammar.md` → `dist-grammar/`):

- **grammar.spec** — one slide per bundled layout variant (`title`/`section`/`content`/`statement`/`media`) and content role (`title`/`subtitle`/`quote`/`attribution`): the heading/paragraph `data-role` emission and the bundled `[data-variant~="…"]` CSS (the `statement` variant's centering, the `media` variant's zeroed padding) render for real in a CLI-built artifact, not just the jsdom-level unit tests in `packages/core` and `packages/themes`.

These run in CI as the `gates` job (which also runs the post-build bundle-isolation and CLI build-integration unit tests).
