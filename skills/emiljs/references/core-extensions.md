# Extensions

An extension is a JS module that adds build-time behavior to a deck, such as rendering a code fence of its own language. A deck lists the ones it uses in the document frontmatter. Extensions run in `emiljs build`, `dev`, `export` and `build --check`.

## Turn one on

```yaml
---
extensions:
  - callouts # emiljs-extensions/callouts/ or emiljs-extensions/callouts.js next to the deck
  - ./tools/shout.js # a file, or a folder with an index.js
  - { name: charts, options: { palette: muted } }
---
```

- A bare name is a built-in extension, else `emiljs-extensions/<name>/` or `emiljs-extensions/<name>.js` next to the deck.
- A path starts with `./` or `/` and is relative to the deck. `ext/a.js` (no `./`) is an error.
- Options always go under `options:`. `{ name: charts, palette: muted }` is rejected.
- List order is the order they apply. If two claim the same fence language or hook, the later one wins and the build warns.
- A listed extension that cannot be loaded fails the build. It is never skipped silently.

## Built-in extensions

| Name | What it does | Turned on by |
|------|--------------|--------------|
| `shiki` | Syntax highlighting ([code-highlighting](code-highlighting.md)) | Default; `enabled: false` turns it off |
| `katex` | `$...# Extensions

An extension is a JS module that adds build-time behavior to a deck, such as rendering a code fence of its own language. A deck lists the ones it uses in the document frontmatter. Extensions run in `emiljs build`, `dev`, `export` and `build --check`.

## Turn one on

```yaml
---
extensions:
  - callouts # emiljs-extensions/callouts/ or emiljs-extensions/callouts.js next to the deck
  - ./tools/shout.js # a file, or a folder with an index.js
  - { name: charts, options: { palette: muted } }
---
```

- A bare name is a built-in extension, else `emiljs-extensions/<name>/` or `emiljs-extensions/<name>.js` next to the deck.
- A path starts with `./` or `/` and is relative to the deck. `ext/a.js` (no `./`) is an error.
- Options always go under `options:`. `{ name: charts, palette: muted }` is rejected.
- List order is the order they apply. If two claim the same fence language or hook, the later one wins and the build warns.
- A listed extension that cannot be loaded fails the build. It is never skipped silently.

 and `$...$` math as MathML | Always on |
| `graphviz` | A `dot` fence drawn as inline SVG ([diagrams](#diagrams-graphviz)) | List it: `extensions: [graphviz]` |

### Diagrams (graphviz)

````md
```dot
// alt: Markdown becomes HTML through emil.js
digraph { rankdir=LR; Markdown -> "emil.js" -> HTML }
```
````

- Drawn at build time to static SVG in the surrounding text color (it follows a dark theme), so it prints and exports as vector. No script runs on the page.
- It is a `<figure role="img">` with a text alternative. By default the alternative is generated from the graph (its nodes and edges). A `// alt: ...` line in the fence replaces it: write one when the diagram means more than its labels do.
- Options: `engine` (`dot` default, `neato`, `fdp`, `sfdp`, `circo`, `twopi`, `osage`, `patchwork`) and `inheritColors: false` (Graphviz's own black on white). Colors the DOT sets itself are kept.
  ```yaml
  extensions:
    - { name: graphviz, options: { engine: neato } }
  ```
- A DOT syntax error is a warning naming the extension, and the fence stays a plain code block.
- It works under `--sanitize` (the SVG is reduced to inert shapes and text) and in the editor app, but not in the Quarto `emiljs` format, which warns and leaves the `dot` fence as a code block (the embedded build has no graphviz).

## Write one

A single file:

```js
// tools/shout.js
import { defineExtension } from '@emiljs/extension';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export default defineExtension({
  name: 'shout', // lower case letters, digits, hyphens
  apiVersion: 1, // required
  build: {
    fences: {
      shout: (code) =>
        `<p class="ext-shout-line" data-ext-shout="loud">${esc(code.trim().toUpperCase())}</p>`,
    },
  },
});
```

Or a folder, where the files beside `index.js` fill the matching fields (set a field in one place only):

```
emiljs-extensions/callouts/
  index.js     default export: defineExtension({ name, apiVersion, build, optionsSchema })
  style.css    becomes `css`
  runtime.js   becomes `runtime.code`
  template.md  becomes `templates`
```

## Runtime half (behavior on a built page)

`runtime.js` (or `runtime.code`) is one self-contained module, `export default (deck, options) => { ... }`, that adds behavior such as `deck.steps.define(...)` to a deck. It may return a cleanup function. The build writes it as a classic script before the runtime (`extensions/<name>.js`, or inline with `--self-contained`), in deck-mode output only, so it works from disk. No `import`, exactly one `export default`, or the build fails naming the extension. Declare `runtime: { enhancement: true }`: the build half must already give complete static HTML, and the runtime only enhances it. See [steps-behaviors](steps-behaviors.md) and `examples/extensions/step-counter`.

What `build` can contain: `fences.<lang>` (return HTML, or a falsy value to fall through), `highlightCode`, `renderMath`, `transformHtml` (string in, string out), `markdownIt` (install markdown-it plugins). Each hook gets `ctx` with `options`, `mode` (`trusted` or `untrusted`), `frontmatter` and `warn(message)`.

## CSS, vocabulary and layouts (no code needed)

An extension can be only declarations. `examples/extensions/callouts` is the minimal case: `index.js` (`name`, `apiVersion`, `vocabulary`), `style.css` and `template.md`.

- `css` (`style.css`) is delivered in this extension's own cascade layer, `@layer emiljs-ext.<name>`, with later extensions in the list winning over earlier ones. The theme's and the deck's own CSS are unlayered, so they always beat an extension: a theme can restyle any extension without a specificity fight. An extension cannot override base or theme CSS, so style your own classes rather than fighting an existing rule.
- `vocabulary` lists the `classes`, `variants` and `layouts` the extension provides. A host merges the classes and variants into the theme's vocabulary with `mergeExtensionVocabulary` (the CLI build does not lint classes, so nothing rejects an unlisted one). Declaring a name another listed extension already declares is a warning naming both.
- `templates` (`template.md`) is an ordinary deck whose slides carry `layout-name` (SPEC A27), and they appear in the editor's layout picker. Start the file with an empty document frontmatter (`---` then `---`). The picker's order is: the baseline layouts, then each extension in list order, then the theme's own, a same-named layout replacing the earlier one. A layout in `vocabulary.layouts` with no template is fine (the CSS provides it). A template layout that is not listed in `vocabulary.layouts` is a warning.
- `optionsSchema` validates the extension's `options`; a problem is a warning. The `extensions` frontmatter key can be checked per deck against each loaded extension's schema (`extensionsKeySchema` in `@emiljs/core`).
- A theme can ship as an extension (its CSS and layouts) and be listed in `extensions:` while `theme:` stays as it is.

## Install one from GitHub

`emiljs add org/name@tag` writes the repository (its root is the extension folder: `index.js` plus optional `style.css`, `runtime.js`, `template.md`) to `emiljs-extensions/<name>/`, where `<name>` is the lower-cased repository name (`--as <name>` to change it), then list that name in `extensions:`. It prints the line to add, records the commit and checksums in `emiljs-extensions/extensions.lock.json`, and does not run anything it downloads, so read `index.js` first (an extension is code that runs in your build). Re-running needs `--force`. Commit `emiljs-extensions/` so a build needs no network. To publish one, push its folder as a repository root and tag it.

## See what a build includes

`emiljs extensions list deck.md` prints the extensions a build of that deck would use (built-in defaults first, then each listed one, with its source and what it provides) and the warnings, without building. `emiljs extensions inspect deck.md` (or a name or `./` path) prints every slot and notes a runtime half without `runtime.enhancement: true`. Both take `--json`. In `emiljs dev`, editing a local extension (its files, or a module it imports) reloads the page, and a mistake is printed while the last good page stays.

## Rules to follow

- The build half must not use Node built-ins or the filesystem, so it runs the same in the CLI, the editor and Quarto (the Quarto `emiljs` format loads `emiljs-extensions/` folders next to the document with the same loader). Escape anything from the source you put in HTML.
- Markup an extension emits uses `data-ext-<name>` attributes and `ext-<name>-*` classes. Never `emiljs-` or `data-emiljs-`.
- A fence handler's output replaces the code block. The block keeps its anchor through a wrapper `div`, so the editor can still select it.
- Under `--sanitize` the output still goes through the sanitizer: use only already-allowed tags, plus `data-ext-*`.

## Trust

An extension is code that runs in the build, so it runs only on a trusted build:

- `--sanitize` never imports a third-party extension (it is skipped with a warning). Built-in ones still load.
- `--no-extensions` skips every third-party extension on `build`, `dev` and `export`. Use it on a deck from a source you do not know.

## Not supported yet

- The `vocabulary.layouts` names are carried and reported but nothing constrains a layout name in a deck.
- Nothing about Shiki and KaTeX is left for later: they are the built-in extensions (above).
- Loading from `node_modules`, and publishing to npm.
- In the editor app only the first-party extensions load (today `graphviz`); a local file or folder extension is reported and the deck shows without it.

See [core-frontmatter](core-frontmatter.md) for the `extensions` key and [core-cli](core-cli.md) for the flags.
