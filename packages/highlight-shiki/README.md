# @emiljs/highlight-shiki

[Shiki](https://shiki.style) syntax highlighting for emil.js, as a `highlightCode` hook for `@emiljs/core`'s `setMarkdownHooks` (SPEC A20). Core bundles no highlighter; this is the first adapter.

## In a deck (CLI)

```yaml
---
highlight: shiki
highlight-style: github-dark # optional, any Shiki theme; default github-light
---
```

`emiljs build` and `emiljs export` load the highlighter and register it for that build.

## Programmatic

```ts
import { setMarkdownHooks } from '@emiljs/core';
import { createShikiHighlighter, fenceLanguages } from '@emiljs/highlight-shiki';

const { highlightCode, css } = await createShikiHighlighter({
  theme: 'github-dark',
  langs: fenceLanguages(markdown),
});
setMarkdownHooks({ highlightCode });
// ship `css` with the deck
```

The hook is synchronous, so the async work (loading grammars) happens once in `createShikiHighlighter`. A language that was not loaded or that Shiki does not know returns `undefined`, and core renders a plain block.

## Notes

- Output carries inline `style="color:..."`, so it is trusted-mode only: the untrusted (`sanitize`) path strips the colors.
- `css` makes the inner `code` transparent so emil.js's code background does not paint over Shiki's own `<pre>` background.
