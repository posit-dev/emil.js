# CLI

```
emiljs build  <input> [--out dir] [--mode scroll|deck|print] [--sanitize] [--theme name]
                      [--self-contained] [--asset-inline-limit <bytes>] [--no-notes]
                      [--og-image [auto|slide-N]] [--check] [--browser <path>]
                      [--no-extensions]
emiljs dev    <input> [--port n] [--open] [--no-extensions]
emiljs export <input> --format pdf|png|pptx [--range 1-3,5] [--scale 2] [--steps]
                      [--out path] [--browser <path>] [--theme name] [--no-extensions]
emiljs export <input> --og-image [auto|slide-N] [--out path] [--browser <path>]
emiljs grammar add <lang...> | fetch <deck> | list [query] [--dir grammars] [--quarto]
emiljs extensions list <deck> | inspect <deck|name> [--no-extensions]
emiljs add <org/name[@tag]> [--dir emiljs-extensions] [--force] [--as <name>]
```

CLI flags override frontmatter.

## build

Writes `index.html`, `emiljs.css`, `theme.css`, the deck runtime (for `--mode deck`) and a copy of the deck's assets. Warnings carry a code; treat a clean build as the success check.

| Flag | Effect |
|------|--------|
| `--mode` | `scroll` (default static page), `deck` (one slide at a time), `print` |
| `--sanitize` | Untrusted input: raw HTML goes through an allowlist, inline highlight colors are dropped |
| `--self-contained` | One `.html` with CSS, runtime and assets inlined. Assets over `--asset-inline-limit` (default 100 KB) stay external and are listed |
| `--no-notes` | Leave speaker notes out of the output (same as `notes: false` in the frontmatter). They are otherwise in the HTML, hidden, so a shared deck leaks them |
| `--fetch-fonts` | Download `provider: google` fonts at build time so output works offline |
| `--no-extensions` | Skip every third-party extension the deck lists (`build`, `dev`, `export`). Use it on a deck from an unknown source. `--sanitize` also never runs them: [core-extensions](core-extensions.md) |
| `--check` | Warn (never fail) about slides whose content overflows the slide box, with the slide, the block and its `file:line`. Needs a browser; a missing one is a warning |

Per-asset opt-out of inlining: `data-inline="false"` on an `<img>` or `<video>`, or a frontmatter `noInline: [path, ...]`.

## dev

Live-reload server. `--open` opens the browser.

## export

Drives a browser you already have; none is bundled. Browser resolution: `--browser`, then `EMILJS_BROWSER` or `CHROME_PATH`, then well-known Chrome, Chromium and Edge locations.

| Format | Result |
|--------|--------|
| `pdf` | One slide per page at the deck aspect |
| `png` | One `slide-N.png` per slide, `--scale` sets pixel ratio |
| `pptx` | Editable shapes by coordinate mapping, not screenshots |

PPTX limits: no inline run formatting, CSS effects, tables, SVG, or highlighting structure yet, and text uses a standard Office typeface instead of web fonts.

`--range 1-3,5` selects slides.

`--steps` (PDF only) makes one page per step: a slide with S steps is S + 1 pages (base state, then each step), a slide with none stays one page, and `--range` picks the slides first. Script behaviors do not run on those pages. With PNG or PPTX it is an error; they always export the final state.

## Highlighting grammars

`emiljs extensions list deck.md` shows what a build would include (the built-in defaults, then each extension the deck lists, with its source and what it provides) and any conflict warnings, without building; `inspect` shows every slot and flags a runtime half that does not declare `runtime.enhancement`, and takes a single extension name or `./` path as well as a deck. Both take `--json`. See [core-extensions](core-extensions.md).

`emiljs add org/name@tag` installs an extension from a GitHub repository (its root is the extension folder) into `emiljs-extensions/<name>/` and prints the `extensions:` line to add; it records the commit and file checksums in `emiljs-extensions/extensions.lock.json`, never runs what it downloads, and refuses to overwrite without `--force`. Commit the folder with the deck. See [core-extensions](core-extensions.md).

`emiljs grammar fetch deck.md` downloads TextMate grammars for fence languages the deck uses that have none yet, and prints an `extensions:` entry with `options.langs` to paste. It is the only command besides `--fetch-fonts` that uses the network, and only when you run it. See [code-highlighting](code-highlighting.md).

## Embedding

`buildDeck` from `@emiljs/cli` builds in-process (used by the Quarto `emiljs` format), with warnings returned as `{ code, message }` instead of printed.
