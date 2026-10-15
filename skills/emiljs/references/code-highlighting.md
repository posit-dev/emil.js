# Code highlighting

Fenced code blocks that name a language are highlighted at build time with Shiki. It is on by default; there is nothing to configure for common languages.

````md
```r
cars <- mtcars |> subset(cyl == 4)
```
````

## Options (document frontmatter)

| Key | Effect |
|-----|--------|
| `shiki: false` | Turn highlighting off |
| `shiki-style: github-dark` | Shiki theme name. Default is `github-light`, or `github-dark` under `theme: dark` |
| `shiki-style: themes/mine.json` | A VS Code theme JSON file, relative to the deck |
| `shiki-langs` | Extra languages as TextMate grammar JSON files |
| `shiki-aliases` | Fence names that highlight as another language |

```yaml
shiki-langs:
  - grammars/zig.json
  - { path: grammars/frob.json, name: frob, aliases: [fb] }
shiki-aliases:
  rscript: r
```

## Languages

Only languages the deck's fences use are loaded. An unknown language stays a plain block. A warning (`HIGHLIGHT_LANG_UNAVAILABLE`) appears only when the deck set `shiki: true` explicitly.

To add a language: `emiljs grammar fetch deck.md` downloads grammars for fence languages that have none yet and prints the `shiki-langs:` lines to paste. `emiljs grammar add zig` does it for one language.

Other warning codes: `HIGHLIGHT_THEME_INVALID`, `HIGHLIGHT_GRAMMAR_INVALID` (grammar missing, not JSON, or lacking `name` and `scopeName`), `HIGHLIGHT_ALIAS_UNAVAILABLE`.

## Notes

- Output uses inline colors, so it is dropped under `--sanitize`
- A fence with no language is not highlighted
- Keep code short enough to fit the slide: split a long listing across slides
