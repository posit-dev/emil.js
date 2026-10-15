# Accessible authoring

The static output is accessible by construction. These are the parts an author or an agent can still get wrong. Check each when drafting or repairing a deck.

## What the build already does

- Every slide is a labeled region: `aria-roledescription="slide"` and `aria-label="Slide N of M"`
- A hidden live region exists for navigation announcements
- The container is keyboard-focusable and carries `lang` and `dir`
- Checkboxes in task lists are read-only and disabled
- A logo has `alt=""` (decorative) unless `logo-alt` is set

You do not add any of that.

## What the author must do

| Check | Fix |
|-------|-----|
| Image without alt text | Describe what the image shows and why it is there: `![Revenue by quarter, rising from 2 to 5 million](assets/revenue.png)`. Do not write "image of" or repeat the caption |
| Decorative image | Empty alt is correct: `![](assets/divider.svg)` |
| Image placeholder | Keep the prompt as alt text; it is replaced when the picture is added |
| Slide with no heading | Give it a `##` heading so it has a name for navigation and screen readers |
| Heading levels skipped | Go `#`, then `##`, then `###`, never `#` then `###`. Pick levels for structure, not size |
| More than one top heading per slide | One main heading per slide |
| Language not set | `lang:` on the deck; `lang:` and `dir:` on any slide in another language |
| Logo that conveys meaning (a sponsor) | Set `logo-alt` |
| Information carried only by color | Add text or a symbol as well |
| Low contrast | Use the theme's tokens (`fg`, `bg`, `accent`, `muted`) as designed. When overriding colors, keep text contrast at WCAG AA: 4.5 to 1 for normal text, 3 to 1 for large text |
| Reading order | Screen readers follow source order, not visual position. With `.columns`, put the content in reading order. With absolute positioning (`left`, `top`), order the blocks in the source the way they should be read |
| Content only in a `hidden=true` block | Hidden blocks are skipped by assistive tech |
| Link text like "click here" | Use text that names the destination |

## Captions versus alt

`alt` describes the image for someone who cannot see it. A `{.caption}` is visible text for everyone. Write both when the image carries information, and do not copy one into the other: [core-syntax](core-syntax.md).

## Verify

- `emiljs build` and read every warning
- Run axe-core or a similar checker against the built HTML. In the repo, `axe-core` is available as a dev dependency
- axe-core cannot tell you an image needs alt text: a Markdown image always renders with an `alt` attribute, and an empty one reads as "decorative" to axe. It does flag an image that is the only content of a link (`link-name`) and heading levels that skip (`heading-order`). Check every other image's alt text yourself
- Tab through the page in `emiljs dev`
