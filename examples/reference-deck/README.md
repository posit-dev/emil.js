# Reference deck

The deck the Stage 0 gate runs against. It exercises the whole static-first path and is the fixture the Phase D Playwright gates drive.

## What each slide proves

1. **Title** — a plain slide (document defaults, no per-slide config).
2. **Centered / inverse** — per-slide `class` and `variant` resolve to a class token and `data-variant`.
3. **Setext + fragments** — a setext `h2` (text underlined with `---`) stays ordinary content because slides break on `***`; the slide above uses ATX (`##`). Fragments are marked with `data-fragment`, fully visible with no JS, and a raw HTML block passes through the trusted path.
4. **Full-bleed background** — a per-slide `background` paints on the slide canvas (`--slide-bg`) and is clipped to the slide box, not the window.

## Not yet styled: colors are a Stage 2 concern

The deck renders with neutral defaults (black text on white), so the **`inverse` variant looks like a normal slide** and the **background slide's heading is dark-on-dark**. That is expected at Stage 0, not a bug: `@emiljs/core` owns only the token property _names_ and neutral defaults. What `variant: inverse` means (a dark color bucket) and how text color coordinates with a background is the job of `@emiljs/themes` (Stage 2). The DOM already carries every styling hook (`data-variant`, `--slide-bg`, the `--emiljs-*` custom properties) — a theme just supplies the values. Until then, expect the unthemed fallback.

## Build

```
pnpm --filter @emiljs-examples/reference-deck build
```

Emits `dist/{scroll,deck,print}.html`, each self-contained (base.css inlined) so it opens over `file://` with no server. Assets are copied to `dist/assets`.

## Gates

```
pnpm --filter @emiljs-examples/reference-deck test:e2e
```

The build produces the Stage 0 mode files (`dist/{scroll,deck,print}.html` from `scripts/build.mjs`), plus the **CLI-built deck artifact** (`dist/index.html` via `emiljs build`, data-mode=scroll baseline + injected runtime), an **autoplay fixture** (`dist-autoplay/index.html` from `deck-autoplay.md`), two **themed artifacts** (`dist-dark/` and `dist-editorial/` from `deck-dark.md` / `deck-editorial.md`) that select a bundled non-default `theme:`, and a **local-theme artifact** (`dist-custom/` from `deck-custom.md`, selecting `theme: ./themes/brand.scss`) so the full YAML → CLI → injected-CSS path is exercised for both bundled names and a user-supplied SCSS file.

Runs the Playwright suite in `e2e/` (build first):

Stage 0:

- **axe.spec** — the scroll artifact is axe-core clean (WCAG 2 A/AA).
- **print.spec** — print-to-PDF is one page per slide.
- **scale.spec** — geometry relative to the slide box is identical at 400px and 4000px (uniform scale, no reflow).
- **wedge.spec** — `prefers-reduced-motion` disables smooth scrolling; `prefers-color-scheme: dark` flips the theme tokens.

Stage 1 (deck runtime):

- **deck.spec** — JS-off falls back to the scroll baseline (non-load-bearing); JS-on upgrades to deck mode; keyboard nav (`KeyboardEvent.key`); reduced-motion disables transitions; the enhanced deck is axe-clean.
- **timed.spec** — autoplay auto-advances with an operable pause control (WCAG 2.2.2); JS-off ignores autoplay.
- **hmr.spec** — `emiljs dev`: a single-slide edit updates the DOM with no full reload.

Stage 2 (themes):

- **theme.spec** — the CLI resolves `theme: dark` / `theme: editorial` (bundled), `theme: ./themes/brand.scss` (a user-supplied SCSS file it compiles), and `theme: [dark, ./themes/brand.scss]` (a layered/additive list) and injects the CSS after `base.css`. The rendered `--emiljs-bg` (dark, custom) and `--emiljs-font-family` (editorial) differ from the light default; the layered deck proves list order (brand's `bg` wins, the dark base's `font-family` shows through).

These run in CI as the `gates` job (which also runs the post-build bundle-isolation and CLI build-integration unit tests).
