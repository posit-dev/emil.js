# @emiljs/ext-graphviz

Graphviz diagrams for emil.js: the built-in `graphviz` extension. A `dot` fence is drawn at build time as an inline SVG, so the deck stays static HTML (it prints, exports as vector and needs no script).

## In a deck

It is opt-in. List it in the frontmatter:

````md
---
extensions:
  - graphviz
---

```dot
// alt: Markdown becomes HTML through emil.js
digraph { rankdir=LR; Markdown -> "emil.js" -> HTML }
```
````

`emiljs build`, `dev` and `export` load it on demand (the WASM is only paid for by a deck that lists it). It is first-party, so it also loads under `--sanitize` and `--no-extensions`.

## Output

One `<figure class="ext-graphviz-figure" data-ext-graphviz="dot" role="img" aria-label="...">` holding the SVG (SPEC A46 namespace). The text alternative is the `// alt:` line of the fence when there is one, else a description generated from the graph Graphviz drew ("Directed graph with 4 nodes and 3 edges. Nodes: ... Edges: ..."), or just the counts when the list would be long. Write your own for a diagram that means more than its labels.

The SVG is drawn in the surrounding text color with no white background (`stroke="currentColor"`), so it follows a dark theme. Colors the DOT source sets itself are kept. Graphviz's XML prolog, doctype, comments and element ids are dropped (ids repeat across diagrams and nothing uses them).

## Options

```yaml
extensions:
  - name: graphviz
    options:
      engine: neato # dot (default), neato, fdp, sfdp, circo, twopi, osage, patchwork
      inheritColors: false # keep Graphviz's black on white
```

A DOT syntax error is a warning naming the extension, and the fence stays a plain code block.

## Programmatic

```ts
import { createExtensionRegistry, emit } from '@emiljs/core';
import { createGraphvizExtension } from '@emiljs/ext-graphviz';

const registry = createExtensionRegistry([await createGraphvizExtension()]);
emit(deck, { extensions: registry });
```

`graphvizExtension(viz)` takes an existing `@viz-js/viz` instance, for a host that has already loaded it.

## Design notes

- **Isomorphic and deterministic.** `@viz-js/viz` carries Graphviz as inlined WASM, with no Node built-in, and the same source gives the same SVG in Node, in a browser bundle and under Deno (tested in `@emiljs/cli`). `@viz-js/viz` is pinned to an exact version because an upgrade changes Graphviz's output.
- **Size.** About 1.2 MB of WASM, which is why it is a separate opt-in module and not part of the single-file `emiljs-build.mjs` that quarto-cli vendors.
- **Untrusted mode.** The diagram goes through the same sanitizer as everything else. Core keeps a small SVG subset (inert shapes and text, no `script`, `style`, `foreignObject`, `image`, `use`, `href`, and no attribute value with `url(`, `javascript:` or `data:`), so a diagram survives `--sanitize` and a hostile label cannot add markup.
