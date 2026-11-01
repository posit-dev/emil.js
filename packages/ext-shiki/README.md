# @emiljs/highlight-shiki

[Shiki](https://shiki.style) syntax highlighting for emil.js, as a `highlightCode` hook for `@emiljs/core`'s `setMarkdownHooks` (SPEC A20). Core bundles no highlighter; this is the first adapter.

## In a deck (CLI)

```yaml
---
shiki: true
shiki-style: github-dark # optional, any Shiki theme; default github-light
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

## Your own languages

`createShikiHighlighter` and `createEmbeddedHighlighter` take `grammars` (TextMate grammar objects, with `name` and `scopeName`) and `aliases` (`{ rscript: 'r' }`), so a language outside the bundled set can be added without bundling it. The CLI reads them from `shiki-langs` and `shiki-aliases` in the deck's frontmatter (see the CLI README). The result reports `brokenAliases`, aliases whose target is not loaded.

## Your own theme

Both entries also take `customTheme`, a VS Code color theme object with a `name` (`{ name: 'house', tokenColors: [...], colors: {...} }`), registered under that name and used instead of `theme`. The CLI reads it from `shiki-style: themes/house.json` (a value with a path separator or a `.json` suffix is a file, otherwise a theme name), relative to the deck. A missing or invalid file is a `HIGHLIGHT_THEME_INVALID` warning and the default theme is used. The block keeps the theme's own background and token colors.

## Embedded build

`@emiljs/highlight-shiki/embedded` exports `createEmbeddedHighlighter`, a synchronous version with a fixed set of languages (bash, css, diff, html, javascript, json, markdown, python, r, sql, toml, typescript, xml, yaml) and themes (`github-light`, `github-dark`), statically imported so it fits in the single-file `emiljs-build.mjs`. Its output is byte-identical to the full entry's for the languages and themes they share. Both entries report the deck's fence languages they cannot highlight in `unavailable`.

## Notes

- Output carries inline `style="color:..."`. On the untrusted (`sanitize`) path the token colors survive (a span's `style` is not filtered, SPEC A43), but the `<pre>`'s own `style` (background and base color) is stripped.
- `css` makes the inner `code` transparent so emil.js's code background does not paint over Shiki's own `<pre>` background.
