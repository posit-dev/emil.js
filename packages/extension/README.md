# @emiljs/extension

The types and `defineExtension` helper for emil.js extensions. It has no runtime dependencies, so an extension never depends on `@emiljs/core`.

```ts
import { defineExtension } from '@emiljs/extension';

export default defineExtension({
  name: 'shout',
  apiVersion: 1,
  build: {
    fences: { shout: (code) => `<p class="ext-shout">${code.toUpperCase()}</p>` },
  },
});
```

An extension is a plain object with up to four kinds of contribution: build-time hooks (`build`), CSS and vocabulary, a page-side `runtime`, and `options` with a JSON Schema. Only `name` and `apiVersion` are required. A deck turns extensions on with the `extensions:` frontmatter list. The registry that orders them, reports conflicts and composes their hooks is `createExtensionRegistry` in `@emiljs/core`.

The build half must be isomorphic: no Node built-ins and no filesystem, so the same extension gives the same HTML from the CLI, the editor, React and Quarto.

Markup an extension emits uses `data-ext-<name>` attributes and `ext-<name>-*` classes (SPEC A46). See `packages/contract/SPEC.md` A46 and A47.
