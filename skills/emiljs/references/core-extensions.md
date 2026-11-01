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

What `build` can contain: `fences.<lang>` (return HTML, or a falsy value to fall through), `highlightCode`, `renderMath`, `transformHtml` (string in, string out), `markdownIt` (install markdown-it plugins). Each hook gets `ctx` with `options`, `mode` (`trusted` or `untrusted`), `frontmatter` and `warn(message)`.

## Rules to follow

- The build half must not use Node built-ins or the filesystem, so it runs the same in the CLI, the editor and Quarto. Escape anything from the source you put in HTML.
- Markup an extension emits uses `data-ext-<name>` attributes and `ext-<name>-*` classes. Never `emiljs-` or `data-emiljs-`.
- A fence handler's output replaces the code block. The block keeps its anchor through a wrapper `div`, so the editor can still select it.
- Under `--sanitize` the output still goes through the sanitizer: use only already-allowed tags, plus `data-ext-*`.

## Trust

An extension is code that runs in the build, so it runs only on a trusted build:

- `--sanitize` never imports a third-party extension (it is skipped with a warning). Built-in ones still load.
- `--no-extensions` skips every third-party extension on `build`, `dev` and `export`. Use it on a deck from a source you do not know.

## Not supported yet

- `css`, `vocabulary`, `templates` and `runtime` are accepted and validated but not delivered to the page yet.
- Configuring Shiki and KaTeX as extensions: highlighting still uses the `shiki*` keys ([code-highlighting](code-highlighting.md)).
- `emiljs extensions list` and `inspect`, `emiljs add`, loading from `node_modules`, and extensions in the editor app.

See [core-frontmatter](core-frontmatter.md) for the `extensions` key and [core-cli](core-cli.md) for the flags.
