# Reference deck

The deck the Stage 0 gate runs against. It exercises the whole static-first path and is the fixture the Phase D Playwright gates drive.

## What each slide proves

1. **Title** — a plain slide (document defaults, no per-slide config).
2. **Centered / inverse** — per-slide `class` and `variant` resolve to a class token and `data-variant`.
3. **Setext + fragments** — a setext `h2` (text underlined with `---`) stays ordinary content because slides break on `***`; the slide above uses ATX (`##`). Fragments are marked with `data-fragment`, fully visible with no JS, and a raw HTML block passes through the trusted path.
4. **Full-bleed background** — a per-slide `background` paints on the slide canvas (`--slide-bg`) and is clipped to the slide box, not the window.

## Build

```
pnpm --filter @emiljs-examples/reference-deck build
```

Emits `dist/{scroll,deck,print}.html`, each self-contained (base.css inlined) so it opens over `file://` with no server. Assets are copied to `dist/assets`.

## Gates

```
pnpm --filter @emiljs-examples/reference-deck test:e2e
```

Runs the Playwright suite in `e2e/` (build first):

- **axe.spec** — the scroll artifact is axe-core clean (WCAG 2 A/AA).
- **print.spec** — print-to-PDF is one page per slide.
- **scale.spec** — an element's geometry relative to the slide box is identical at 400px and 4000px (uniform scale, no reflow).
- **wedge.spec** — `prefers-reduced-motion` disables smooth scrolling; `prefers-color-scheme: dark` flips the theme tokens.

These run in CI as the `static-gates` job.
