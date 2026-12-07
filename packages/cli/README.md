# @emiljs/cli

The Node command-line front-end for emil.js: build a Markdown deck to static HTML, serve it with live reload while authoring, and export it to PDF / PNG / PPTX or a social card. It is a thin front-end over the contract; the same artifact the browser renders is what the exporters snapshot.

## Commands

```
emiljs build  <input> [--out dir] [--mode scroll|deck|print] [--sanitize] [--theme name]
                      [--self-contained] [--asset-inline-limit <bytes>] [--no-notes]
                      [--og-image [auto|slide-N]] [--check] [--browser <path>]
                      [--no-extensions]

emiljs dev    <input> [--port n] [--open] [--no-extensions]

emiljs export <input> --format pdf|png|pptx [--range 1-3,5] [--scale 2] [--steps]
                      [--out path] [--browser <path>] [--theme name] [--no-extensions]
emiljs export <input> --og-image [auto|slide-N] [--out path] [--browser <path>]

emiljs grammar add <lang...> | fetch <deck> | list [query]
                      [--dir grammars] [--quarto] [--grammars-version <v>]

emiljs extensions list <deck> | inspect <deck|name> [--no-extensions] [--json]

emiljs add <org/name[@tag]> [--dir emiljs-extensions] [--force] [--as <name>]

emiljs new deck  <dir>  [--title <title>]
emiljs new theme <name> [--dir <dir>]
emiljs new theme-package <name> [--dir <dir>]
emiljs extensions new <name> [--dir <dir>]

emiljs lint-theme <file.css...> [--strict] [--json]
emiljs lint-template <file.css|file.template.md...> [--strict] [--json]
```

`emiljs lint-theme` (issue #550) checks a theme file the way the bundled themes are checked, with the engine in `@emiljs/themes/lint`. It loads the shared rules and the `default` token values beneath the file, as every build does, so a theme that only overrides a few tokens is checked against the palette it will really sit on. Findings have three severities:

| Severity | Rules                                                                                                                                                                       | Exit code                         |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| error    | `syntax`, `unknown-token-assigned`, `unknown-token-read`, `duplicate-token`, `slide-box-escape`                                                                             | non-zero                          |
| warning  | `percent-or-viewport-units`                                                                                                                                                 | non-zero only with `--strict`     |
| info     | `contrast-low`, `contrast-unchecked`, `hardcoded-color`, `missing-prefers-contrast`, `missing-color-scheme`                                                                  | never                             |

```
brand.css
  error   unknown-token-assigned  line 3: `--emiljs-acent` is not a registered token. Check the spelling against the token vocabulary.
  warning percent-or-viewport-units  line 9: `padding: 5%` resolves against the scaled surface, so it changes with the window size. Derive it from `--emiljs-basis`.
  info    contrast-low  Variant `.emiljs .slide[data-variant~="dusk"]`: `muted` on `bg` is 3.20:1, below the 4.5:1 WCAG AA minimum.
  1 error, 1 warning, 1 info note
```

Contrast is checked for literal hex, `rgb()`, `hsl()` and named colors, for the theme's palette and for each variant block that re-points palette tokens. Anything else (`oklch`, `color-mix`, a `var()` chain) is reported as `contrast-unchecked`. A deliberate hardcoded color is silenced with `/* emiljs-lint-ignore hardcoded-color */` on the line before the declaration or the rule. After a file's findings it prints the variants the theme adds to the bundled starter set (`variants: dusk, ember`), the `[data-variant~="x"]` selectors its CSS styles, which are the ones the schema, the editor's Variant dropdown and the AI skills offer for that theme (issue #552). `--json` prints one object with `files` (each with its `findings` and `variants`), the `errors`, `warnings` and `infos` counts, and `passed`.

`build` and `dev` run the same lint, once, on a theme the deck brings itself (a local `.css` path or an npm package, not a bundled name) and print its errors and warnings as one `THEME_LINT` warning per theme. They never fail the build, and info findings stay out of them.

`emiljs new` (issue #230) scaffolds a project with the right file names in place, and never overwrites an existing file. `new deck my-talk` writes `my-talk/deck.md` (a title and two starter slides) and an empty `my-talk/assets/`. `new theme brand` writes `brand.css`, generated from the token registry in `@emiljs/themes`: every stable token is assigned as `--emiljs-<stem>` with the default theme's value, and every unstable token is listed commented out, so the file follows the token bridge as written. It also re-points `muted` to `fg` under `@media (prefers-contrast: more)`, so the scaffold passes `emiljs lint-theme` with no findings. Use it with `theme: ./brand.css`. Names that clash with a bundled theme (`default`, `dark`, `editorial`) are rejected.

`new theme-package sunrise` (issue #281) writes a whole template package into `sunrise/`: `sunrise.css` (the `new theme` stylesheet plus a commented `@font-face` showing the `theme:fonts/...` wiring), a starter `sunrise.template.md` with three layouts (Title, Content, Title with Picture), an empty `sunrise.assets/` with a `fonts/` folder, and a `package.json` whose `"."` export is the CSS and whose `lint` script runs both linters. The CSS, template and assets directory are siblings sharing one base name, which is how the resolver finds them. It refuses a folder that already has files in it.

`emiljs lint-template` checks a package's layout skeletons against the CSS they render under (core's base CSS, the shared rules, the `default` tokens and class vocabulary, then the package's own CSS). Give it the theme `.css` or the `.template.md`; the siblings are found by name. Rules: error `parse-error`, `no-template`, `no-layouts`, `duplicate-layout-name`, `unknown-style-token`; warning `missing-layout-name`, `unknown-variant` (no loaded CSS styles `[data-variant~="x"]`), `unknown-class` (no loaded CSS defines `.x`), `missing-theme-asset` (a `theme:<ref>` in a skeleton or an `@font-face` that `<name>.assets/` does not hold). Errors exit non-zero, warnings only with `--strict`. The class check reads selectors out of the CSS, so a class added at run time by an extension may need a rule or will be reported.

`emiljs grammar` (issue #410) is the only command besides `--fetch-fonts` that uses the network, and only when you run it: builds never do. It downloads TextMate grammars from the [`tm-grammars`](https://www.npmjs.com/package/tm-grammars) package for the `shiki` extension's `langs` option. `add zig` writes `grammars/zig.json` and `grammars/zig.LICENSE` (the grammar's own license text) and prints the `extensions:` entry (with `options.langs`) to add; it also downloads the languages the grammar embeds (julia needs cpp). `fetch deck.md` does the same for the deck's fence languages that have no grammar yet (the deck's own `langs` count as having one). `list [query]` searches the available names and aliases. `--quarto` targets the single-file build, which only has 14 languages built in, so it fetches whatever else the deck uses and prints the entry under `format: emiljs:`. The `tm-grammars` release is pinned (`grammars/grammars.lock.json` records it with a SHA-256 per file, and a rerun reuses the recorded release), so reruns give the same files. The deck is never edited: the lines are printed for you to paste.

`emiljs build --check` (issue #86) warns about slides whose content runs past the slide box, which would otherwise be cropped without a word. It needs a browser (the same discovery as `export`, or `--browser <path>`), measures a throwaway scroll-mode copy of the deck, and only ever warns: the build is already written, the exit code is unchanged, and a missing browser is a warning too. Each finding gives the slide, the block, how far it overflows, and the Markdown line it starts on:

```
1 slide(s) have content past the slide edge, which is cropped (not blocking, build shipped anyway):
  - slide 2 (deck.md:13): list "one two three four five six seven eight nine te…" runs 350px past the bottom
```

A code block that scrolls inside its own box is not reported, since nothing is cropped.

Deck-level options also come from the document frontmatter (`self-contained: true`, `ogImage: auto`, `aspect`, `autoplay: 4`, `loop: true`); **CLI flags override frontmatter**.

Highlighting is on by default (issue #418): fenced code blocks that name a language are highlighted at build time through `@emiljs/ext-shiki` (issue #23), a built-in extension, and `extensions: [{ name: shiki, enabled: false }]` opts out. A deck with no fenced code never creates a highlighter. By default a block is rendered in both `github-light` and `github-dark`, and the slide's `color-scheme` picks one (the bundled `dark` theme and a dark variant set it), so code is right on a light slide and on a dark one. The `shiki` entry's `options.themes` (`{ light, dark }`) picks the pair, and `options.style` (a Shiki theme) pins one theme on every slide; `themes` wins if both are set. A value with a path separator or `.json` suffix is a VS Code theme JSON file relative to the deck, read at build time (a bad file is a `HIGHLIGHT_THEME_INVALID` warning and the default pair is used). Only the languages the deck's fences use are loaded, and a language Shiki does not know stays a plain block, with a `HIGHLIGHT_LANG_UNAVAILABLE` warning when the entry has `enabled: true` (a deck that never asked is not warned). Applies to `build`, `export` and `dev`. The output uses inline colors, so it is dropped under `--sanitize`. The bundled `emiljs-build.mjs` highlights too, with a fixed set of languages and themes (see Embedding below).

A deck can add languages without any of that being bundled. The `shiki` entry's `options.langs` lists TextMate grammar JSON files (the shape VS Code extensions and the [`tm-grammars`](https://www.npmjs.com/package/tm-grammars) package ship), by path relative to the deck: a path, or `{ path, name, aliases }` to set the fence names. `options.aliases` makes a fence name highlight as another language:

```yaml
extensions:
  - name: shiki
    enabled: true # optional: load it even with no language fence
    options:
      langs:
        - grammars/zig.json
        - { path: grammars/frob.json, name: frob, aliases: [fb] }
      aliases:
        rscript: r
```

The grammars are read from the deck folder at build time, so this works the same in `emiljs build` and in the embedded build, and adds nothing to the bundle. A grammar that is missing, not valid JSON or without `name` and `scopeName` is a `HIGHLIGHT_GRAMMAR_INVALID` warning and its fences stay plain; an alias whose target is not loaded is a `HIGHLIGHT_ALIAS_UNAVAILABLE` warning. A grammar that embeds other languages needs those loaded too (list them in `options.langs`).

## Extensions

A deck turns extensions on with the `extensions:` frontmatter list (SPEC A47), in the order it wants them applied. An entry is a bare name, a `./` or `/` path from the deck, or an object with `name` or `src` plus `options` (checked against the extension's own schema):

```yaml
extensions:
  - callouts # emiljs-extensions/callouts/ or emiljs-extensions/callouts.js
  - ./tools/shout.js # a file, or a folder with an index.js
  - { name: charts, options: { palette: muted } }
```

An extension is either a single `.js` ES module that default-exports `defineExtension({ name, apiVersion: 1, ... })` (from `@emiljs/extension`), or a folder: `index.js` plus optional `style.css`, `runtime.js` and `template.md`, which fill the extension's `css`, `runtime.code` and `templates`. Setting the same field in `index.js` and in its sibling file is an error. The build half (`build.fences`, `build.highlightCode`, `build.renderMath`, `build.transformHtml`, `build.markdownIt`) is applied by every command that renders the deck (`build`, `dev`, `export`, `build --check`), and what was loaded prints as one `extensions: name (source), ...` line after `emiljs build`. `css` goes into `theme.css`. Each third-party extension is in its own cascade layer (`@layer emiljs-ext.<name>`, with characters outside `A-Za-z0-9_-` replaced by `-`, later extensions in the list winning), below the unlayered theme and deck CSS, so a theme can override an extension but an extension cannot override base or theme CSS. The built-in Shiki and KaTeX stylesheets stay unlayered, as before. `vocabulary` (`classes`, `variants`, `layouts`) is merged across extensions and a name two extensions both declare is a warning. The merged result is on the registry for a host to pass to `mergeExtensionVocabulary` in `@emiljs/themes`, which folds it into a theme vocabulary for `generateThemeSchema` and the AI skills' validator. The build itself does not run a class lint, and no command does that merge for you yet. `templates` are layout skeletons (`layout-name`, SPEC A27) merged in the order baseline, extensions in list order, then the theme's own. The editor's layout picker does this merge, and the `resolveTemplateDeck` API takes the registry for the same purpose, but no CLI command calls it yet. `resolveTemplateDeck(theme, deckDir, extensions, deckFile)` also reads a deck-local `<deck>.template.md` (`deck.md` gives `deck.template.md`): when it has a named layout it is returned as the whole set, replacing the theme's and the baseline. A template that cannot be parsed is dropped with a warning. The runtime half is written to the page as below.

An extension's `runtime.code` (the file `runtime.js` in the folder form) is a single self-contained module with one `export default (deck, options) => void | cleanup`. In deck-mode output it is written as a classic script before the runtime, to `extensions/<name>.js` (linked) or inlined (`--self-contained`), and pushed onto `window.__EMILJS_EXTENSIONS__`, which the page's runtime runs on every deck (so it works opened from disk). Code with an `import`, or without exactly one `export default`, fails the build, naming the extension. This replaces the old page-script route (`window.__EMILJS_DECKS__`, the `emiljs:deck` event and a `<script src>` in the deck), which is gone. `emiljs dev` injects the scripts too.

- **Resolution.** A bare name is looked up among the built-in extensions first, then in `emiljs-extensions/` next to the deck (a folder before a file). Built-in names are reserved: a local folder or file with one is ignored with an `EXTENSION_NAME_RESERVED` warning, and a `./` path deliberately replaces one. There is no `node_modules` lookup.
- **Failures.** A listed extension that is not found, has a missing or unsupported `apiVersion`, throws when loaded, or is listed twice fails the build with `EXTENSION_LOAD_FAILED`, naming it. Conflicts (two listed extensions claiming the same fence language or hook, last wins), bad `options` and anything an extension reports with `ctx.warn` are `EXTENSION_WARNING` warnings.
- **Scaffold an extension.** `emiljs extensions new my-note` (issue #528) writes a folder extension into `my-note/`: a manifest `index.js` (name, `apiVersion`, a vocabulary of one class and one layout), `style.css`, `template.md`, a `package.json`, and a `deck.md` that loads it with `extensions: [./]`, so `emiljs dev my-note/deck.md` shows it at once. It mirrors `examples/extensions/callouts` and refuses a folder that already has files in it.
- **What a build includes.** `emiljs extensions list deck.md` loads the deck's extensions the way `build` does (a bad entry fails the same way), without building, and prints one line each: the built-in defaults (KaTeX always, Shiki when the deck has a fence) and then what it listed, with the version, the source (`built-in`, a path, `emiljs-extensions/<name>`) and what each provides (fences, hooks, classes, variants, layouts, CSS size, templates, runtime half, options schema), then the warnings (conflicts between extensions, a shadowed built-in name, an extension skipped by `--no-extensions`). `emiljs extensions inspect <deck|name>` prints every slot of each extension, and notes a runtime half that does not declare `runtime.enhancement: true`; given a name or a `./` path instead of a deck it inspects that one extension, resolved from the current folder like a bare name in a deck. With `--json` both print one `{ ok, command, deck?, extensions, warnings }` object, where `extensions` is the registry's report (`name`, `version`, `apiVersion`, `source`, `isDefault`, `fences`, `hooks`, `classes`, `variants`, `layouts`, `cssBytes`, `hasTemplates`, `templateLayouts`, `hasRuntime`, `enhancement`, `hasOptionsSchema`).
- **Installing.** `emiljs add org/name@tag` downloads the GitHub repository `org/name` at `tag` (a tag, branch or commit; the default branch when omitted) and writes it to `emiljs-extensions/<name>/`, where `<name>` is the repository's lower-cased name (`--as <name>` picks another). The repository root is the extension folder: an `index.js` plus optional `style.css`, `runtime.js` and `template.md`, so an extension is published by pushing its folder and tagging it. The layout is flat, not `<org>/<name>`, because that is exactly what a bare name in `extensions:` looks up, and names are unique within a deck anyway. It prints the `extensions:` line to add (the deck is never edited) and `emiljs-extensions/extensions.lock.json` records the source, the commit and a SHA-256 per file. It is the only command besides `grammar` and `--fetch-fonts` that uses the network, and only when you run it: builds never do. Nothing it downloads is imported or run (it first runs when a build lists it), so read `index.js` before you build with it. It refuses a folder that is already there without `--force`, an archive with no `index.js`, a path that leaves the folder, links (dropped), and anything over 500 files or 20 MB, and writes nothing when it fails. Commit `emiljs-extensions/` with the deck, so a build needs no network. A repository's `.git`, `.github` and `node_modules` are left out.
- **In `emiljs dev`.** Editing a local extension reloads the page: its `index.js` and anything it imports, a folder's `style.css`, `runtime.js` and `template.md` (also when one is created), including files outside the deck's folder. The extension is loaded again first, so a mistake is printed and the last good page stays until the next save. A deck edit still swaps the slides in place without a reload.
- **A theme file in `emiljs dev`.** The deck's `theme:` files (a local path, including one outside the deck's folder; issue #559) are watched from the start. Saving one pushes the new theme CSS to the page as a theme-only `emiljs:update` (no slide fragment), so the styles change without a reload and the deck stays on its slide. A file that cannot be read (a save caught half done) is printed and the page keeps its last good styles. Bundled themes are not watched, and `dev` has no `--theme` flag: it reads `theme:` from the deck.
- **Trust.** An extension is code that runs in your build, so `extensions:` runs only on a trusted build. Under `--sanitize` no third-party module is ever imported (importing runs its top-level code): it is skipped with an `EXTENSION_SKIPPED` warning, and only built-in extensions load. `--no-extensions` does the same for any build you do not want to run an unknown deck's extensions in (`build`, `dev` and `export`). The output of an extension that does run still passes through the sanitizer under `--sanitize`.
- **Graphviz.** `extensions: [graphviz]` turns on the built-in `@emiljs/ext-graphviz`: a `dot` fence is drawn at build time as inline SVG (see its README). It is loaded on demand, so a deck that does not list it never pays for the WASM, and it is not part of the single-file `emiljs-build.mjs`. It is first-party, so it also loads under `--sanitize` and `--no-extensions`.
- **Built-ins.** Shiki and KaTeX are built-in extensions that sit at the head of the list, so a listed extension's `highlightCode` or `renderMath` overrides them, silently. A `shiki` entry configures the built-in in place (`enabled: false` turns it off, `options` are `style`, `langs` and `aliases`); KaTeX cannot be turned off. They print in the `extensions:` line only when the deck lists them.
- **`dev`.** The extensions are re-read on every render, with a fresh import of the entry file, so an edited extension is picked up on the next save of the deck. A file the extension imports is still cached, and editing an extension file alone does not trigger a reload yet. An extension that fails to load is logged and the last good page stays.

## build

`build` emits `index.html` plus linked `emiljs.css` (core base), `theme.css`, the deck runtime (for `--mode deck`), and a copied sibling `assets/`.

### Fonts

Self-hosted fonts are declared in the document frontmatter and compile to `@font-face` rules in `theme.css` (`.woff2` only):

```yaml
fonts:
  - family: Fraunces
    src: fonts/Fraunces.woff2 # or a list, or theme:<ref>
    weight: '400 900' # optional; a number or a variable range
```

Then use the family as usual (`style: { header-font-family: "'Fraunces', Georgia, serif" }`), per deck or per slide. A linked build copies the files next to `theme.css`; `--self-contained` inlines them as `data:` URIs (over the limit they stay external and are copied). A missing file or non-woff2 source warns on the console and is skipped.

A theme can bundle its own fonts too: its CSS declares `@font-face { src: url(theme:fonts/x.woff2) }`, with the file in the theme's sibling `<name>.assets/` directory. Builds copy or inline it exactly like a `theme:<ref>` image, and `emiljs dev` serves it from the `/theme-assets/` route.

A web font from Google Fonts needs no file, just a family (and optionally `weights: [400, 700]`, `style: italic`):

```yaml
fonts:
  - family: Inter
    provider: google
    weights: [400, 700]
```

By default the page links the provider's stylesheet, so the font loads over the network when the deck is viewed (and a `--self-contained` build warns that it is not fully portable). Pass `--fetch-fonts` (on `build` and `export`) to download the stylesheet and font files at build time instead: they are written next to the build (or inlined into a self-contained file), so the output works offline and PDF/PNG/PPTX exports no longer depend on the network. Downloads are cached under `~/.cache/emiljs/fonts` (`EMILJS_CACHE_DIR` overrides), so repeat builds need no network, and a font that cannot be downloaded keeps its remote link with a warning. `emiljs dev` always uses the link. Exports wait for fonts to finish loading before capturing.

PowerPoint cannot ship a web font, so `export --format pptx` writes a standard Office typeface instead: the first one in the text's font stack (Arial, Calibri, Georgia, Times New Roman, Courier New and similar), else a fallback by the stack's generic keyword (`serif` to Times New Roman, `sans-serif` to Calibri, `monospace` to Courier New), else Calibri. When a font you declared in `fonts:` gets swapped out, the export prints a one-line warning naming it. A face that only a theme's own stack names is mapped the same way, without a warning.

### Self-contained

`--self-contained` (or `self-contained: true`) emits **one portable `.html`** with CSS in `<style>`, the runtime inlined as `<script>`, and local assets as `data:` URIs. Scroll/deck/print all keep working because only where resources live changes, not the DOM.

Two honesty knobs keep the claim real:

- `--asset-inline-limit <bytes>` (frontmatter `assetInlineLimit`, default 100 KB): assets larger than the limit stay external and are copied as usual.
- Per-asset opt-out: `data-inline="false"` on an `<img>`/`<video>`, or a frontmatter `noInline: [path, ...]` list.

Any asset left external is listed on the console so a not-fully-portable file is never silently produced.

### Embedding (`buildDeck`)

A host that runs emil.js in-process, such as a Quarto format running on Deno, uses `buildDeck` instead of the `emiljs` binary:

```js
import { buildDeck } from '@emiljs/cli';

buildDeck({
  input: 'deck-emiljs.md',
  outFile: 'deck.html', // exactly this file is written
  assets: 'external', // or 'inline': the deck's own images as data URIs
  assetInlineLimit: 100_000, // bytes per inlined asset (the default); larger ones stay external
  onWarning: (w) => console.warn(w.code, w.message),
});
```

CSS and the runtime are always inlined, warnings arrive as `{ code, message }` instead of going to the console, and no social card, network request or sanitizing is involved. Pass `extensions` (a list of extension objects) to build with the deck's extensions after the built-in Shiki and KaTeX: the embedded build never loads modules itself, so resolving and importing them is the host's job. The bundle exports what a host needs for that, so it reads the deck exactly as the CLI does: `normalizeEntries` (the `extensions:` list in its three forms) and `loadExtensionFolder` (the folder form, `index.js` plus `style.css`, `runtime.js` and `template.md`, over a small file reader the host supplies: `readText(path)` returning `undefined` when the file is absent, and `importModule(path)`). A test loads one fixture folder under Deno and under Node and requires the same object. `pnpm --filter @emiljs/cli build` also produces `dist/emiljs-build.mjs`, the same function bundled with everything it needs (including the CSS, runtime and bundled themes) into one ESM file that runs on Node or Deno with no `node_modules`; `pnpm --filter @emiljs/cli embed:release` collects it with a SHA-256, `VERSION` and license files for a GitHub release.

The bundle highlights code too: a deck with fenced code gets the same Shiki markup as `emiljs build`, byte for byte for the languages and themes both have. A single file cannot load grammars on demand, so the bundle carries a fixed set (about +1 MB): bash, css, diff, html, javascript, json, markdown, python, r, sql, toml, typescript, xml and yaml (with their aliases, such as `js` and `yml`), and the `github-light` and `github-dark` themes. Another fence language renders as a plain block and is reported in a `HIGHLIGHT_LANG_UNAVAILABLE` warning; another `style` is an error naming the available ones. The library's own `buildDeck` does not highlight; only the bundle's does.

## export — bring your own browser

The exporters drive a real browser over CDP to snapshot the built artifact. **No browser is bundled and none is ever downloaded.** The shipped CLI uses `puppeteer-core` to connect to a browser you already have; resolution order:

1. `--browser <path>`
2. `EMILJS_BROWSER` / `CHROME_PATH`
3. Well-known Chrome / Chromium / Edge install locations

If none is found, `export` fails with an actionable message. (Tests and CI use Playwright behind the same driver seam; Playwright is never part of the published package.)

| Format | What it does |
|---|---|
| `pdf` | The print path: builds in print mode and prints to PDF with the page's own `@page` CSS. One slide = one page at the deck aspect, pixel-stable vs. on-screen. |
| `png` | Per-slide snapshot of the fixed canvas box, one `slide-N.png` per slide, at `--scale` device pixel ratio. |
| `pptx` | Coordinate mapping (see below). |

`--range 1-3,5` selects slides (default: all). For single-file formats (`pdf`, `pptx`) `--out` may name the file (`deck.pdf`) or a directory.

`--steps` (PDF only) prints one page per step instead of one per slide: a slide with S steps becomes S + 1 pages (the base state with nothing revealed, then each step), and a slide with no steps stays one page. Steps that share a number are one page, and an element over several steps (`count`) is a page per step. `--range` picks the slides first, so `--range 2 --steps` prints every state of slide 2. CSS that keys off step state (the hide rule, a fade, a highlight) prints as it looks on screen; script behaviors do not run, so a script-driven effect prints in its base look. Without `--steps` every slide prints once, in its final state. PNG and PPTX always export the final state, and `--steps` with them is an error.

### PPTX: editable shapes, not screenshots

PPTX is **coordinate mapping, not a screenshot**. The fixed 1280px canvas maps 1:1 onto PowerPoint's absolutely-positioned-shapes-in-EMU model at the exact **9525 EMU/px** (96 DPI): each block-level text element becomes a native text shape (text stays text) and each image becomes a picture shape (image stays image). A slide is never flattened into one image.

Coverage is the **floor**: block-level text, images, and solid slide backgrounds, roughly positioned. Not yet mapped (tracked in [#40](https://github.com/EmilHvitfeldt/emil.js/issues/40)):

- inline-run formatting (bold/italic/links/code spans within a paragraph)
- CSS effects (gradients, shadows, transforms, image backgrounds)
- tables, embedded SVG, code-highlighting structure
- non-16:9 precision and text-box overflow/wrap fidelity

The exporter prints a one-time notice describing these limits so the gap stays visible.

## Social cards (`ogImage`)

`ogImage: auto` (frontmatter) or `--og-image [auto|slide-N]` renders one slide at 1200×630 to `og-image.png` and injects `<meta property="og:image">` + Twitter card tags into the head. On `build` this needs a browser only when a card is requested (the browser import is lazy, so a plain `build` stays browser-free). `export --og-image` writes the card without touching the head.
