# emil.js

An accessible-by-default HTML slides library. Markdown in, static HTML out.

📖 **[Documentation](https://emilhvitfeldt.github.io/emil.js/)**

- **Static-first.** Every slide's content and the print output are plain HTML+CSS: no build step or server needed to read or print a deck. Interactive navigation (keyboard stepping, deck mode) is a JavaScript enhancement layered on top.
- **Print & PDF first-class.** Every deck prints to clean, one-slide-per-page PDF at the deck's aspect ratio, designed in from the start rather than bolted on as a broken afterthought.
- **Accessible & international by default.** `KeyboardEvent.key` nav, ARIA, `prefers-reduced-motion`/`prefers-color-scheme`, RTL.
- **Stable Canvas.** Fixed-aspect slide scaled with pure-CSS `zoom`, so there's no reflow at any window size.
- **One contract, many front-ends.** Standalone CLI, Quarto, and React are peers onto a single HTML contract.

## The Stable Canvas

What you lay out is exactly what every viewer sees. Slides scale to fit any window or screen without ever reflowing or shifting: text stays put, nothing rewraps, and a deck looks the same on a laptop, a projector, or in a PDF. No fiddling with breakpoints, no surprises when you present.

## Writing a deck

A deck is a Markdown file. Deck-wide options go in the top frontmatter; slides are separated by `***`; each slide can carry its own frontmatter for per-slide options like `class`, `variant`, or `background`.

```md
---
title: My deck
lang: en
---

# First slide

Some content.

***

---
class: center
variant: inverse
---

## Second slide

A centered, inverse slide.
```

Then turn it into a deck with the CLI:

```sh
# Build static HTML (deck mode) into dist/
emiljs build deck.md --out dist

# Or serve with live reload while you write
emiljs dev deck.md --open
```

## Packages

| Package            | Purpose                                             |
| ------------------ | --------------------------------------------------- |
| `@emiljs/contract` | Markup contract, JSON Schemas, conformance fixtures |
| `@emiljs/core`     | Markdown parser + emitter + base CSS                |
| `@emiljs/runtime`  | Deck-mode JS enhancement                            |
| `@emiljs/cli`      | Build + dev server                                  |

## Develop

```sh
pnpm install
pnpm -r build
pnpm -r test
```

Requires Node ≥24 and pnpm.

## License

MIT
