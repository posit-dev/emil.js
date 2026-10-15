# Languages, direction and translation

## Language and direction

```yaml
---
lang: ar
dir: rtl
---
```

- Document level sets the default for the container. A slide can override with its own `lang` and `dir`
- `lang` is a BCP-47 tag (`en`, `pt-BR`, `ar`, `ja`). Screen readers switch pronunciation by it
- `dir: rtl` for right-to-left scripts (Arabic, Hebrew, Persian, Urdu)
- `writing-mode: vertical-rl` or `vertical-lr` for vertical East Asian typesetting, at document or slide level. Logical CSS means borders and spacing follow the writing mode automatically
- A mixed-language deck sets the deck `lang` to the main language and overrides only the slides that differ

```md
---
lang: ja
writing-mode: vertical-rl
---

# 縦書きタイトル
```

## Translating a deck

Translate prose, keep structure. A translated deck must have the same slides, the same blocks in the same order, and the same vocabulary.

**Translate**

- Headings, paragraphs, list items, table cell text, blockquote text
- Image alt text and `{.caption}` text
- `title`, `footer`, `logo-alt`, and `{placeholder="..."}` prompts
- Link text

**Leave verbatim**

- Frontmatter keys and structural values: `variant`, `class`, `style:` tokens, `theme`, `aspect`, `background`
- Attribute blocks: `{.fragment}`, `{left=5 top=15}`, `{.columns}`, ids
- Code in fences (translate comments only if asked), `$...$` math, raw `{=html}` fences
- URLs, file paths, and asset names
- The slide separators `***`
- `date` values other than `"auto"`

**Then set**

- `lang` on the deck to the target language
- `dir: rtl` when the target is right-to-left
- `writing-mode` only when the target needs it

**Check**

- Slide count unchanged
- Text that grows (German, Finnish) or shrinks still fits the slide: the canvas is a hard box
- RTL decks: `.columns` order reverses visually with `dir: rtl`, which is usually right. Check any absolutely positioned (`left=`) blocks, since `left` is still the physical left
- Numbers, dates and quotation marks follow the target locale's conventions
- `emiljs build` is warning-free

Unknown or unexpected keys fail validation, so do not add translation-only keys to frontmatter.
