# Structure: YAML, slide breaks, per-slide options, canvas math

## Document frontmatter

Build one YAML block at the top of the file from the Quarto YAML. Emit only the keys below, because emil.js rejects unknown keys. Full key list: [core-frontmatter](../../emiljs/references/core-frontmatter.md).

| Quarto (top level or under `format: revealjs:`) | emil.js | Notes |
|---|---|---|
| `title` | `title` | Plain text, strip Markdown |
| `pagetitle` | `title` | Only when there is no `title`. It sets the browser tab title and makes no title slide |
| `lang` | `lang` | Omit when unset |
| `width`, `height` | `aspect` | `width / height`. Omit when it equals 16:9 (1.7778). Default canvas is 1050 x 700, so a deck with neither key gets `aspect: 1.5` |
| `footer` | `defaults: { footer: ... }` | Plain text, so links become text. Strip `<...>` around a bare URL |
| `slide-number: true` | `defaults: { slide-number: true }` | A format string such as `c/t` also becomes `true`, with a note |
| `logo` | `defaults: { logo: ... }` | Quarto has no alt key: note that `logo-alt` is missing |
| `auto-slide` (ms) | `autoplay` (seconds) | Divide by 1000 |
| `embed-resources: true` | `self-contained: true` | |
| `highlight-style` | `options.style` of the `shiki` entry in `extensions:` (`extensions: [{ name: shiki, options: { style: ... } }]`) | Only `github` to `github-light`, `github-dark`, `monokai`, `nord`, `solarized` to `solarized-light`. Anything else: note and leave the default |
| `theme` naming a reveal theme | `theme: dark` or omit | `dark`, `night`, `moon`, `blood` become `dark`. `default`, `simple`, `white`, `beige`, `serif`, `sky`, `league`, `solarized` become the default (omit the key). Always note it |
| `callout-appearance`, `callout-icon` | same | Pass through |
| `subtitle`, `author`, `institute`, `date` | none | Written onto the title slide, see below |
| `incremental: true` | none | Apply to lists, see [convert-content](convert-content.md) |

A derived format (`format: yule-revealjs`, or any extension format built on revealjs) is converted the same way, with a note: its own keys, plugins and canvas size are unknown, so the 1050 x 700 default is an assumption.

The document block needs at least one key whenever the first slide has its own YAML block. With no `title` or `pagetitle`, use the first heading's text as `title`.

Report in the summary and do not emit: `theme` as a `.scss` file or a list containing one, `_brand.yml`, `css`, `include-in-header`, `include-before-body`, `include-after-body`, `template-partials`, `bibliography`, `csl`, `filters`, `revealjs-plugins`, `execute`, `knitr`, `jupyter`, `engine`, `toc`, `number-sections`.

Reveal runtime keys are only listed once, as a note: `transition`, `background-transition`, `transition-speed`, `navigation-mode`, `controls`, `progress`, `hash`, `history`, `touch`, `chalkboard`, `menu`, `multiplex`, `preview-links`, `auto-stretch`, `center`, `smaller`, `scrollable`.

If a `theme: [default, x.scss]` or `_brand.yml` carries real colors and fonts, suggest the nearest emil.js route in the summary: `style:` tokens ([style-tokens](../../emiljs/references/style-tokens.md)) or a local `.css` theme.

## Title slide

Quarto makes a title slide from the YAML whenever `title` is set. emil.js does not, so write it as the first slide. Skip it when there is no `title`.

````md
---
title: "Deck title"
aspect: 1.5
---

---
variant: title
---

# Deck title

Subtitle

Author name

Institute

2026-10-30
````

- The `# ` heading is the plain-text title, the same as the `title:` key.
- The subtitle goes directly under the title, then author, institute and date, each as its own paragraph. Leave out the ones that are not set.
- `date: today` or `last-modified`: write the date out and note it.
- `title-slide-attributes` (`data-background-color`, `data-background-image`, and so on) map as in the table below, onto this slide's YAML.
- The first slide needs the document block first (with at least one key), then its own slide block. Without that order the slide block is read as the document's and the build fails.

## Slide breaks

| Quarto | emil.js |
|---|---|
| `##` heading (at `slide-level`) | A `***` line before it. Keep the heading as written |
| `#` heading when `slide-level` is 2 | Its own slide, `variant: section`. Content under it before the next `##` stays on that slide |
| `###` and deeper | Content, not a break |
| `---` (or `***`, `___`) directly before a slide-level heading | Just one `***`, no extra slide |
| `---` before anything else | An untitled slide: `***`, then the content |
| A heading inside a fenced div (callout, tabset) | Content, not a break |
| `##` with no text, only attributes (`## {.center background-image="x.webp"}`) | A slide with only its slide YAML and any body. Drop the empty heading line. An image-only slide is fine: it has no text alternative, so mention it once in the summary |
| Content before the first heading that prints something | An untitled slide right after the title slide. A chunk that prints nothing (`include: false`, setup) adds no slide |

Put a blank line before and after every `***`. A `***` directly under a text line becomes literal text.

`navigation-mode: grid` or vertical stacks: flatten to document order.

## Per-slide options: heading attributes to slide YAML

Quarto puts options on the heading: `## Title {background-color="#222" visibility="hidden"}`. emil.js puts them in a `---` block at the start of the slide, before the heading. Remove the moved attributes from the heading and keep any that are content (`#id`).

````md
***

---
hidden: true
style:
  bg: "#222222"
  fg: "#ffffff"
---

## Title
````

| Quarto heading attribute | Slide YAML | Notes |
|---|---|---|
| `background-color="#222"` | `style: { bg: "#222" }` | If the color is dark, also set `fg: "#ffffff"` (reveal flips the text color for you, emil.js does not) |
| `background-image="x.png"` | `background: url(x.png)` and `background-size: cover` | reveal's default size is `cover`. Without a size, emil.js keeps the image's natural size, so add `cover` unless the heading sets `background-size` |
| `background-gradient="linear-gradient(...)"` | `background: "linear-gradient(...)"` | Quote it |
| `background-size="cover"` | `background-size: cover` | Any CSS `background-size` value passes through |
| `background-position`, `background-repeat`, `background-opacity` | none | Note. emil.js's `background-position` is free placement of the image's corner, not CSS keywords |
| `background-video="x.mp4"` | `background-video: x.mp4` | Always muted and looping. Drop `-loop`, `-muted` |
| `background-iframe="https://..."` | `background-iframe: "https://..."` | https only, not interactive. `background-interactive` is a note |
| `visibility="hidden"` | `hidden: true` | `uncounted`: note |
| `.center` | `class: center` | Approximate: it also centers the text horizontally, which reveal does not |
| `.smaller` | none | Note. If `--check` reports overflow, set `style: { font-size: ... }` |
| `.scrollable` | none | Todo `SCROLLABLE` |
| `auto-animate`, `auto-animate-*`, `data-id` | none | Todo `AUTO_ANIMATE` |
| `transition`, `transition-speed`, `background-transition` | none | Note |
| `.incremental`, `.nonincremental` | none | Applies to this slide's lists, see [convert-content](convert-content.md) |
| `.unnumbered`, `.unlisted`, `.nostretch` | none | Drop, no note |
| Any `data-*` | none | Note |
| Any other class (`.red1-full`, `.theme-title1`) | `class: red1-full` | Keep it. emil.js ignores an unknown class, so it has no visual effect until a theme defines it. Note once that custom classes were kept |

Span classes (`[text]{.blue}`) stay as they are, with the same note.

A `::: footer` div in a slide sets that slide's footer: move its text to `footer: "..."` in the slide YAML and remove the div. The footer is plain text, so drop any links and keep their text.

Quote any YAML value containing `#`, `:` followed by a space, or a leading `{` or `[`.

## Canvas and pixel math

Let `W` and `H` be the YAML `width` and `height` (1050 and 700 when unset).

| Source | Result |
|---|---|
| `aspect` | `W / H` (omit when it is 16:9) |
| `.absolute` `left`, `width` in px | `value / W * 100` |
| `.absolute` `top`, `height` in px | `value / H * 100` |
| `right` and `width` | `left = (W - right - width) / W * 100` |
| `bottom` and `height` | `top = (H - bottom - height) / H * 100` |
| A value already in `%` | Drop the unit. `left="55%"` is `left=55` |
| `right="30%"` with a pixel `width` | `left = 100 - 30 - width / W * 100`. Likewise `bottom="20%"` with a pixel `height`: `top = 100 - 20 - height / H * 100` |
| Both `width` and `height` set | Carry both, as reveal stretches to both |
| Image `width="300"` or `300px` (not `.absolute`) | `style="width: Npx"` where `N = px * 1280 / W` (emil.js's canvas is 1280 wide) |
| Image `width="50%"` | `style="width: 50%"` |
| `.column width="40%"` | `width=40` |

Round to one decimal. Examples:

- Default canvas (1050 x 700), `left=100 top=50 width=300`: `left=9.5 top=7.1 width=28.6`
- Canvas 1280 x 720, `top=50 right=50 width=120`: left is `(1280 - 50 - 120) / 1280 * 100`, so `left=86.7 top=6.9 width=9.4`
- Canvas 1050 x 700, an image `width=300`: `300 * 1280 / 1050` is 366, so `style="width: 366px"`
