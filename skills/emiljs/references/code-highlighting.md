# Code highlighting

Fenced code blocks that name a language are highlighted at build time with Shiki, a built-in extension (see [core-extensions](core-extensions.md)). It is on by default; there is nothing to configure for common languages.

````md
```r
cars <- mtcars |> subset(cyl == 4)
```
````

## Options (the `shiki` entry of `extensions:`)

Shiki is configured by an entry named `shiki` in the `extensions:` list. The entry configures the built-in in place; it never adds a second copy. The old top-level `shiki`, `shiki-style`, `shiki-langs` and `shiki-aliases` keys are gone, and a deck that still has one is rejected with a message pointing here.

| Entry field | Effect |
|-------------|--------|
| `enabled: false` | Turn highlighting off (replaces `shiki: false`) |
| `enabled: true` | Load Shiki even when no fence names a language, and warn about unavailable languages (replaces `shiki: true`) |
| `options.style: github-dark` | Shiki theme name. Default is `github-light`, or `github-dark` under `theme: dark` |
| `options.style: themes/mine.json` | A VS Code theme JSON file, relative to the deck |
| `options.langs` | Extra languages as TextMate grammar JSON files |
| `options.aliases` | Fence names that highlight as another language |

```yaml
extensions:
  - name: shiki
    options:
      style: github-dark
      langs:
        - grammars/zig.json
        - { path: grammars/frob.json, name: frob, aliases: [fb] }
      aliases:
        rscript: r
```

To turn it off: `extensions: [{ name: shiki, enabled: false }]`.

## Languages

Only languages the deck's fences use are loaded. An unknown language stays a plain block. A warning (`HIGHLIGHT_LANG_UNAVAILABLE`) appears only when the `shiki` entry has `enabled: true`.

To add a language: `emiljs grammar fetch deck.md` downloads grammars for fence languages that have none yet and prints the `extensions:` entry (with `options.langs`) to paste. `emiljs grammar add zig` does it for one language.

Other warning codes: `HIGHLIGHT_THEME_INVALID`, `HIGHLIGHT_GRAMMAR_INVALID` (grammar missing, not JSON, or lacking `name` and `scopeName`), `HIGHLIGHT_ALIAS_UNAVAILABLE`.

## Notes

- Output uses inline colors, so it is dropped under `--sanitize`
- A fence with no language is not highlighted
- Keep code short enough to fit the slide: split a long listing across slides
