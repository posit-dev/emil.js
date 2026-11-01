# @emiljs/ext-shiki

[Shiki](https://shiki.style) syntax highlighting for emil.js: the built-in `shiki` extension (`shikiExtension`, on `@emiljs/extension`), whose `highlightCode` hook `@emiljs/core` applies (SPEC A20). Core bundles no highlighter; this is the first adapter.

## In a deck (CLI)

Highlighting is on by default. Configure it with an entry named `shiki` in the deck's `extensions:` list (SPEC A47):

```yaml
---
extensions:
  - name: shiki
    options:
      style: github-dark # optional, any Shiki theme; default github-light
---
```

`emiljs build`, `dev` and `export` load the highlighter and register it for that build. `enabled: false` on the entry turns it off.

## As an extension

`shikiExtension(highlighter)` wraps a ready highlighter as an `apiVersion: 1` extension named `shiki`: its `build.highlightCode` and its stylesheet (`css`), with `SHIKI_OPTIONS_SCHEMA` as the options schema. Loading grammars and reading the deck's `options` is the host's job (it touches the filesystem); the extension itself is isomorphic, and a test bundles it for the browser and runs it under Node and Deno. `@emiljs/ext-shiki/setting` exports `shikiSetting(entries)`, which reads a deck's `shiki` entry out of its `extensions:` list and has no Shiki in it.

## Programmatic

```ts
import { setMarkdownHooks } from '@emiljs/core';
import { createShikiHighlighter, fenceLanguages } from '@emiljs/ext-shiki';

const { highlightCode, css } = await createShikiHighlighter({
  theme: 'github-dark',
  langs: fenceLanguages(markdown),
});
setMarkdownHooks({ highlightCode });
// ship `css` with the deck
```

The hook is synchronous, so the async work (loading grammars) happens once in `createShikiHighlighter`. A language that was not loaded or that Shiki does not know returns `undefined`, and core renders a plain block.

## Your own languages

`createShikiHighlighter` and `createEmbeddedHighlighter` take `grammars` (TextMate grammar objects, with `name` and `scopeName`) and `aliases` (`{ rscript: 'r' }`), so a language outside the bundled set can be added without bundling it. The CLI reads them from the `langs` and `aliases` options of the deck's `shiki` entry (see the CLI README). The result reports `brokenAliases`, aliases whose target is not loaded.

## Your own theme

Both entries also take `customTheme`, a VS Code color theme object with a `name` (`{ name: 'house', tokenColors: [...], colors: {...} }`), registered under that name and used instead of `theme`. The CLI reads it from the `style` option, `style: themes/house.json` (a value with a path separator or a `.json` suffix is a file, otherwise a theme name), relative to the deck. A missing or invalid file is a `HIGHLIGHT_THEME_INVALID` warning and the default theme is used. The block keeps the theme's own background and token colors.

## Embedded build

`@emiljs/ext-shiki/embedded` exports `createEmbeddedHighlighter`, a synchronous version with a fixed set of languages (bash, css, diff, html, javascript, json, markdown, python, r, sql, toml, typescript, xml, yaml) and themes (`github-light`, `github-dark`), statically imported so it fits in the single-file `emiljs-build.mjs`. Its output is byte-identical to the full entry's for the languages and themes they share. Both entries report the deck's fence languages they cannot highlight in `unavailable`.

## Notes

- Output carries inline `style="color:..."`. On the untrusted (`sanitize`) path the token colors survive (a span's `style` is not filtered, SPEC A43), but the `<pre>`'s own `style` (background and base color) is stripped.
- `css` makes the inner `code` transparent so emil.js's code background does not paint over Shiki's own `<pre>` background.
