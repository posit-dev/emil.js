# Step behaviors (script on steps)

Use CSS first: [core-steps](core-steps.md) styles steps by state with no script. Write a behavior only when an effect needs script (measuring, driving a widget, animating along a path, building steps).

A behavior is a function of the current step. You say what one step element looks like at a state. The runtime calls it on every path that changes what is visible, so do not write show and hide handlers, keep a counter, or reverse by hand.

## Minimal behavior

```js
deck.steps.define({
  match: '.count-up',                       // a selector for step elements
  apply(member, state, ctx) {               // state: 'before' | 'current' | 'after'
    member.el.textContent = String(ctx.local * 10);   // ctx.local: 0, then 1..count
  },
});
```

Pair it with Markdown: `- {.step .count-up count=3}` gives an element this drives over three presses.

## Where to get `deck`

- Vanilla ESM: `const deck = enhance(root)`
- A built page (the CLI's output): an extension's runtime half, see below
- React: `useEmilDeck().stepsApi` (same four calls; `steps` there is the count)

A behavior on a built page ships as an extension (see [core-extensions](core-extensions.md)). Its runtime half is a file with one `export default (deck, options) => { ... }`:

```js
// emiljs-extensions/mine/runtime.js, next to an index.js: export default { name: 'mine', apiVersion: 1, runtime: { enhancement: true } };
export default (deck, options) => {
  deck.steps.define({ match: '.fx', apply(m, state, ctx) {} });
};
```

```yaml
extensions:
  - mine
```

- The build writes it to `extensions/mine.js` (linked) or inlines it (`--self-contained`), before the runtime, so it is registered in time. It only goes in deck-mode output
- It may return a cleanup function, which runs when the deck is destroyed
- The file must be self-contained: no `import`, one `export default`
- It does not run under `--sanitize` unless the extension is built in (a third-party extension is never loaded there)
- The old page-script route (`window.__EMILJS_DECKS__`, the `emiljs:deck` event and a `<script src>` line in the deck) is gone
- Make the behavior an absolute function of the step and prove it with `converge` from `@emiljs/runtime/testing`: `examples/extensions/step-counter` is a working example

## Hooks

| Hook | Runs | Rules |
|------|------|-------|
| `apply(member, state, ctx)` | for each element whose state or progress changed | Required. Absolute: derive the look from `state` and `ctx.local`, never from the previous press. |
| `before(member, change, ctx)` | before the state is stamped | Read geometry here. Return a snapshot, read `ctx.snapshot` in `apply`. |
| `settle(change, members, ctx)` | once per change after all `apply` | State from the whole group. Each member has `state` and `local`. |
| `prepare(member, ctx)` | each time the slide is entered | Return a cleanup. **Idempotent**: it runs again on every entry, so build DOM once and keep it. |

`member` is `{ el, start, width, target, payload }`: `target` is the element `for` names, `payload` is the element's own `data-step-*` attributes camel-cased (`data-step-turn-id` is `turnId`) without `at`, `count`, `for` and `reveal`.

## `ctx` you will use

- `ctx.instant`: true for jumps, entries, loads and reduced motion. Do not animate.
- `ctx.cause`: `step`, `jump`, `enter` or `restore`. `ctx.direction`: `forward`, `backward` or `none`.
- `ctx.after(ms, fn)` and `ctx.frame(fn)`: timers the runtime cancels when superseded. Use these, not `setTimeout`.
- `ctx.signal`: aborted when superseded or when the slide is left.
- `ctx.animate(el, keyframes, { duration })`: the transition from the first keyframe (before) to the last (shown). The runtime reverses it from where it is if the user steps back mid-flight. Write it once, forward.
- `ctx.surface`, `ctx.scale`, `ctx.toSlide(rect)`: the slide's fixed-size canvas. Layout units inside it do not change with the window, so place overlays in `offsetLeft`/`offsetTop` units with no counter-scaling. Convert a viewport rectangle with `ctx.toSlide`.

## `deck.steps`

- `define(behavior)`: any time; a late one applies at once.
- `rescan()`: after a script added or removed step elements.
- `claim(el, count)`: a `[data-step]` element's width when only a script knows it. `null` drops it.
- `idle()`: resolves when nothing is in flight. The container has `data-emiljs-steps-busy` meanwhile. Wait on this in tests, not on a timeout.

A `claim` or `rescan` inside a hook takes effect right after the change.

## Patterns

- **Cursor or pointer moved by several gates**: compute its position from the states of all gates (`data-emiljs-step-state` is already stamped when `apply` runs), not from the last press.
- **Group value** (a pan, an index): `settle`.
- **Steps built by script**: add the `[data-step]` elements once in `prepare`, then `rescan()`.
- **Width known to a script**: `claim` it in `prepare`.

## Testing a behavior

- `enhance(root, { instant: true })` makes every change instant and turns the slide transition off
- Wait on `await deck.steps.idle()` (or `data-emiljs-steps-busy` leaving the container), never a timeout
- `converge` from `@emiljs/runtime/testing` runs a fast sequence of moves and returns what you observed next to what a direct jump to the same place gives. Assert they are equal; a counter-based behavior fails it

```js
import { converge, snapshotAttrs } from '@emiljs/runtime/testing';
const { moved, jumped } = await converge({
  build: () => deck(),
  setup: (d) => d.steps.define(behavior),
  observe: (root) => snapshotAttrs(root, ['data-line']),
  moves: (d) => { d.nextStep(); d.prevStep(); d.nextStep(); },
});
expect(moved).toBe(jumped);
```

## Mistakes to avoid

- A counter that changes on `current` drifts after a jump or going back. Read `state` and `ctx.local` instead.
- A non-idempotent `prepare` duplicates its DOM every time the slide is entered.
- Reversing an animation by hand. `ctx.animate` does it.
- Assuming the effect shows in the filmstrip, presenter preview or per-step print pages. They stamp state but do not run script.
- Expecting a step count a script produces to exist before its slide is first entered. A link or a back landing past the known count is clamped.

## Built in

One behavior ships and is always registered: video clips (a step gate whose `for` names a `<video>`; see [core-steps](core-steps.md)). It is a worked example of the shape: it decides in `settle` from the latest revealed gate of each video, so a jump, a link and going back all land on the same picture, and its stop timer is `ctx.after`, which a change of mind cancels.

## Not supported yet

- A `.js` file convention or frontmatter key that loads your own behaviors for you
