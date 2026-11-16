# Steps (stepped reveal)

A step is an element that appears on a keypress in deck mode. Steps are visible in print, scroll and the static HTML, so nothing is lost in export.

## Write a step

```md
- Always shown
- First press {.step}
- Second press {.step}
- Also the second press {.step at=2}
```

- `{.step}` goes where any `{...}` attribute goes: a heading, a paragraph, a list item, an image, or a fenced div
- Steps reveal in document order, one press each
- `at=N` pins a number. Elements with the same number appear together, and a lower number later in the slide reveals earlier
- Numbers are compacted: a lone `at=5` is one press, not five

- `.incremental` on a fenced div (`::: incremental`) or on a list steps every item. Around a list each item is a step, around plain paragraphs each paragraph is. Items already marked `{.step ...}` keep their own marking
- There is no global `incremental: true` in the frontmatter

Mistake to avoid: write `at=2`, not `data-step-at=2`. The `data-step-*` names are what the build emits.

## One element, several steps

```md
::: {.step count=3}
A block that changes over three presses.
:::
```

`count=N` makes one element span N steps. The next step starts after them. Use it for a block whose look changes per press (highlighted lines, a growing diagram), where the effect reads its progress from CSS (below).

## Keep it visible: reveal=none

```md
Always on screen, but styled per step. {.step reveal=none}
```

The element is never hidden, but it still gets the state attributes, so CSS can restyle it as the deck steps. Use it when a step changes how something looks, not whether it is there.

## Trigger another element: gates and for

```md
::: {#chart}
The chart.
:::

::: {.step for="#chart"}
:::
```

An empty step is a gate: it has no content of its own. `for` names a target on the same slide, and the target gets the gate's state as `data-emiljs-step-target-state`. The target is not hidden by default. A `for` selector that matches nothing logs a warning in the browser, so check the id.

## Style by state (CSS only)

In deck mode the runtime stamps state on the DOM. Write the final look as the default and describe the earlier states as changes, so print and the static HTML show the final look with no extra work.

```css
/* the final look is the default */
.fade { transition: opacity 200ms; }
/* the change, only while the step has not happened yet */
.fade[data-emiljs-step-state="before"] { opacity: 0; }

/* style only the step that was just revealed */
.mark[data-emiljs-step-state="current"] { background: yellow; }
```

| Where | Attribute or property | Values |
|-------|-----------------------|--------|
| a step element | `data-emiljs-step-state` | `before`, `current`, `after` (never two at once) |
| a step element | `--emiljs-step-local` | 0 before, 1 to N inside its range, N after |
| a `for` target | `data-emiljs-step-target-state` | same three values |
| the slide | `data-emiljs-step`, `--emiljs-step`, `--emiljs-steps` | the deck's current step and the total |

- Prefer `transition` on these attributes over `@keyframes`: the browser retargets a transition when the user steps back mid-animation
- Do not add `!important`. The runtime's own hiding sits in a cascade layer, so your plain rule already wins
- A plain `visibility: visible` on a step also wins, which un-hides it. Do not set `visibility` on a step unless that is the point
- Steps get no default transition
- Put CSS in a theme file, or in a raw `<style>` block in a trusted deck. None of this exists in static, scroll or print output, which is the point

## Ready-made effects

Two classes ship with the bundled vocabulary, so most decks need no CSS:

```md
- Fades in on its step {.step .fade}
- Highlighted while it is the current step {.step .highlight-current}
```

- `.fade`: invisible before its step, then fades in (and back out when stepping back)
- `.highlight-current`: highlighted in the accent color while its step is the current one, normal before and after
- Both print as the finished slide and need no script. Under reduced motion the fade is instant
- They turn off with `vocabulary: false` (see [style-tokens](style-tokens.md)), as do all bundled classes
- Not available: `fade-up`, `grow`, `highlight-red` and the other reveal.js fragment classes. Write CSS (above) for those

## Play a clip of a video

An empty step (a gate) that names a `<video>` with `for` plays a clip of it:

```md
<video id="demo" src="demo.mp4" muted playsinline></video>

::: {.step for="#demo" data-step-start=2 data-step-end=6}
:::
```

- `data-step-start` and `data-step-end` are seconds. Start defaults to 0, and with no end the clip plays to the end of the video
- Several gates can name one video, each a clip of its own. The latest revealed gate decides what the video shows
- It plays on a forward press only. A jump, a link, going back, or reduced motion leaves the video paused at the clip's start; a gate that has gone by shows its last frame
- Moving on does not cut a clip short, and leaving the slide pauses it
- Give the video `muted` (browsers refuse autoplay with sound) and, for it to play on a phone, `playsinline`
- It is built in: there is nothing to register

## Per-step data

Any other `data-step-*` attribute is yours and passes through, including when building with `--sanitize`:

```md
::: {.step data-step-turn=4}
:::
```

A behavior reads it as `member.payload` (see [steps-behaviors](steps-behaviors.md)).

## Linking to a step

With the URL hash on (the CLI turns it on for a page with one deck), `#s3/2` opens slide 3 at step 2, without animation, and the address updates as you step. A step past the slide's last is clamped.

## Script on steps

When CSS is not enough: [steps-behaviors](steps-behaviors.md).

## Printing each step

`emiljs export deck.md --format pdf --steps` prints one page per step: S + 1 pages for a slide with S steps (the base state, then each step). Without `--steps`, and in a plain browser print, every slide prints once with everything shown. CSS state effects print as on screen; script behaviors do not run. See [core-cli](core-cli.md).

## Not supported yet

- `. . .` pauses and `.incremental` lists: write `{.step}` on each item
