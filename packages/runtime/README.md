# @emiljs/runtime

Deck mode for emil.js: progressive enhancement over the static HTML that `@emiljs/core` emits. It adds windowing, keyboard navigation, steps, transitions, timed advance, the presenter view and the URL hash. The static page is complete without it, and `destroy()` puts back the exact static artifact.

It contains no `@emiljs/core` code: the two meet only through the HTML contract.

## Use it

```ts
import { enhance } from '@emiljs/runtime';

const deck = enhance(document.querySelector('.emiljs'), { hash: true });
deck.nextStep();
deck.on('stepchange', ({ step, steps, cause, direction }) => {});
deck.destroy();
```

Or load the standalone bundle (`dist/auto.global.js`), which enhances every `.emiljs` container on the page. The CLI does this for you. Options go in `window.__EMILJS_OPTIONS__` or a sibling `<script type="application/json" class="emiljs-config">`.

| Option | Default | Meaning |
|--------|---------|---------|
| `transition` | `'fade'` | Between slides: `'fade'`, `'slide'` or `false`. |
| `autoplay` | `false` | Advance every N ms, with a pause control. |
| `loop` | `false` | Wrap from last to first, and back. The CLI sets it from `loop: true` in the document frontmatter. |
| `hash` | `false` | Keep `#s3` (or `#s3/2`, with the step) in the URL, and start where it points. The auto entry turns it on when a page has one deck. |
| `presenter` | `true` | The `S` key opens the presenter view. |
| `instant` | `false` | No animation anywhere: every step change is instant, as under reduced motion whatever the setting, and the slide transition is off. For tests and capture tooling. |
| `viewDistance`, `mediaDistance` | `1` | How far around the current slide to mount and to load media. |

## Steps

The runtime numbers steps (`{.step}`, `at`, `count`) from the DOM, stamps their state for CSS, and runs step behaviors. See the [step behaviors reference](../../docs/reference/step-behaviors.qmd) for `deck.steps.define`, `rescan`, `claim` and `idle`, and the guide for [styling by step state](../../docs/guide/writing-a-deck.qmd).

## Built-in behavior

Every deck registers one behavior, `videoClips` (also exported): a step gate whose `data-step-for` names a `<video>` plays a clip of it, between `data-step-start` and `data-step-end` seconds, on a forward press. See the [step behaviors reference](../../docs/reference/step-behaviors.qmd#built-in-video-clips).

## Testing code that runs on steps

`@emiljs/runtime/testing` has the helpers for it. `converge({ build, setup, observe, moves })` runs a sequence of moves with no waiting between them, lets everything settle, and returns what `observe` saw next to what it sees after a direct jump to where the moves ended: a behavior that is an absolute function of the step gets the same string both ways. `settle(deck)` and `snapshotAttrs(root, names)` are the pieces. Pair it with `enhance(root, { instant: true })` and `deck.steps.idle()`, and wait on those (the container has `data-emiljs-steps-busy` while anything is in flight) instead of a timeout.

## Pages with no runtime

`dist/steps.global.js` is the step helpers alone, for a page that is not a deck. It enhances nothing and puts `snapshotSlide`, `stepCount` and `expandStepsForPrint` on `window.__emiljsSteps`. The CLI loads it into the print page for `emiljs export --format pdf --steps`, which prints one page per step.

## Extensions' runtime halves

`enhance(root, { extensions })` runs each `RuntimeExtension` (`{ name, options?, run(deck, options) }`, exported with `runExtensions`) once on the deck after it is enhanced; `run` may return a cleanup function, which runs when the deck is destroyed. One that throws is reported with its name and skipped. This is how a deck's extensions add behavior (`deck.steps.define`, events) to a built page: the CLI writes each extension's `runtime.code` as a classic script that pushes onto `window.__EMILJS_EXTENSIONS__`, and the auto entry passes that list to `enhance`. See [the step behaviors reference](../../docs/reference/step-behaviors.qmd#as-an-extension).

## Events

`ready`, `slidechange`, `stepchange` and `destroy`. The payload has `index`, `total`, `step` and `steps`, and for slide and step changes also `from`, `direction`, `cause`, `shown` and `hidden`.

## Exports

The DOM-free pieces are exported so another renderer can drive the same behavior: the navigation state machine (`navGo`, `navNext`, `navNextStep`, ...), the step plan and controller (`planSlide`, `stepCount`, `StepController`), `injectStyle`, `activateMedia` and `openPresenter`. `@emiljs/react` is built on them.
