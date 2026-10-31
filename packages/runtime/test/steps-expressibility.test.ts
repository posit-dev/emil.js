import { afterEach, describe, expect, test } from 'vitest';
import type { StepBehavior } from '../src/steps/types.js';
import type { EmilDeck } from '../src/types.js';
import { cleanup } from './support.js';
import {
  converge,
  deckWith,
  snapshotAttrs,
  type Convergence,
} from './convergence.js';

afterEach(() => {
  cleanup();
  history.replaceState(null, '', '/');
});

/**
 * The five shapes the extensions under ~/Github need, each written only as an
 * absolute `apply` (plus `settle`, `claim` and `rescan` where the shape needs
 * them). They are test fixtures, not shipped behaviors. Each runs through the
 * same four sequences and must end exactly where a jump to that place does.
 */
const ATTRS = [
  'data-line',
  'data-seen',
  'data-pan',
  'data-index',
  'data-cursor',
  'data-active',
];

/** Four ways to get somewhere: straight through, interrupted, away and back, and out on the last step. */
const scenarios: Array<[string, (deck: EmilDeck) => void]> = [
  [
    'all the way forward, then all the way back',
    (d) => {
      for (let i = 0; i < 6; i++) d.nextStep();
      for (let i = 0; i < 6; i++) d.prevStep();
    },
  ],
  [
    'interrupted: forward, back, forward, back, forward again',
    (d) => {
      d.nextStep();
      d.nextStep();
      d.prevStep();
      d.nextStep();
      d.nextStep();
      d.prevStep();
      d.nextStep();
    },
  ],
  [
    'away and back: step in, jump to slide 2, jump back',
    (d) => {
      d.nextStep();
      d.nextStep();
      d.go(1);
      d.go(0);
    },
  ],
  [
    'out on the last step and back in by going backward',
    (d) => {
      for (let i = 0; i < 6; i++) d.nextStep();
      d.nextStep(); // onto slide 2
      d.prevStep(); // back onto slide 1, fully revealed
      d.prevStep();
    },
  ],
];

interface Shape {
  html: string;
  /** Build the behaviors; they may need the deck (to claim or rescan). */
  behaviors(deck: EmilDeck): StepBehavior[];
}

const shapes: Record<string, Shape> = {
  // code-line-style: one element, N steps, its progress is the step it is on.
  'one element over several steps (code-line-style)': {
    html: '<pre id="code" class="code" data-step data-step-count="3">x</pre><p data-step id="after">after</p>',
    behaviors: () => [
      {
        match: '.code',
        apply(m, _state, ctx) {
          m.el.setAttribute('data-line', String(ctx.local));
        },
      },
    ],
  },

  // timeline: the whole group drives one derived value on an ancestor.
  'a group that drives one derived value (timeline)': {
    html: '<p class="event" data-step id="e1">1</p><p class="event" data-step id="e2">2</p><p class="event" data-step id="e3">3</p>',
    behaviors: () => [
      {
        match: '.event',
        apply(m, state) {
          m.el.setAttribute('data-seen', state);
        },
        settle(change, members) {
          const shown = members.filter((m) => m.state !== 'before').length;
          change.slide.setAttribute('data-pan', String(shown));
        },
      },
    ],
  },

  // easycarousel: the step count is only known to a script, via claim.
  'a width only a script knows (carousel)': {
    html: '<div id="car" class="carousel" data-step data-step-slides="4"></div>',
    behaviors: (deck) => [
      {
        match: '.carousel',
        prepare(m) {
          deck.steps.claim(m.el, Number(m.payload.slides) - 1);
        },
        apply(m, _state, ctx) {
          m.el.setAttribute('data-index', String(ctx.local));
        },
      },
    ],
  },

  // cursor-fragments: content-free gates that move one target, with no bookkeeping.
  'gates that move one target (cursor)': {
    html: '<div id="screen">screen</div><div class="gate" data-step data-step-for="#screen" data-step-to="10"></div><div class="gate" data-step data-step-for="#screen" data-step-to="20"></div><div class="gate" data-step data-step-for="#screen" data-step-to="30"></div>',
    behaviors: () => [
      {
        match: '.gate',
        // Absolute: the cursor is wherever the latest-revealed gate says, read
        // from the stamped state, never from the previous press.
        apply(m) {
          const gates = Array.from(
            m.el.closest('section')!.querySelectorAll<HTMLElement>('.gate'),
          ).filter(
            (g) =>
              g.getAttribute('data-step-for') ===
                m.el.getAttribute('data-step-for') &&
              g.getAttribute('data-emiljs-step-state') !== 'before',
          );
          const last = gates.at(-1);
          m.target!.setAttribute(
            'data-cursor',
            last?.getAttribute('data-step-to') ?? '',
          );
        },
      },
    ],
  },

  // magic-move: a script builds more steps after load, and rescans.
  'steps a script builds after load (magic-move)': {
    html: '<div id="mm" class="magic" data-step data-step-blocks="3"></div>',
    behaviors: (deck) => [
      {
        match: '.magic',
        // `prepare` runs again every time the slide is entered, so a behavior
        // that builds DOM builds it once and keeps it.
        prepare(m) {
          if (m.el.querySelector('.block')) return;
          for (let i = 1; i < Number(m.payload.blocks); i++) {
            const span = document.createElement('span');
            span.className = 'block';
            span.setAttribute('data-step', '');
            span.id = `mm-${i}`;
            m.el.appendChild(span);
          }
          deck.steps.rescan();
        },
        apply() {},
      },
      {
        match: '.block',
        apply(m, state) {
          m.el.setAttribute('data-active', state === 'before' ? 'no' : state);
        },
      },
    ],
  },
};

for (const [shapeName, shape] of Object.entries(shapes)) {
  describe(shapeName, () => {
    for (const [scenarioName, moves] of scenarios) {
      test(scenarioName, async () => {
        const spec: Convergence = {
          build: () => deckWith(shape.html),
          setup: (deck) => {
            for (const b of shape.behaviors(deck)) deck.steps.define(b);
          },
          observe: (root) => snapshotAttrs(root, ATTRS),
          moves,
        };
        const { moved, jumped } = await converge(spec);
        expect(moved).toBe(jumped);
        // Not vacuous: the behaviors really wrote into the DOM.
        expect(moved.length).toBeGreaterThan(0);
      });
    }
  });
}

describe('the convergence check can fail', () => {
  test('a behavior that counts presses instead of reading the step drifts from a jump', async () => {
    let presses = 0;
    const spec: Convergence = {
      build: () =>
        deckWith(
          '<p class="x" data-step id="a">a</p><p class="x" data-step id="b">b</p>',
        ),
      setup: (deck) => {
        presses = 0;
        deck.steps.define({
          match: '.x',
          apply(m, state) {
            if (state === 'current') presses++;
            m.el.setAttribute('data-line', String(presses));
          },
        });
      },
      observe: (root) => snapshotAttrs(root, ['data-line']),
      moves: (d) => {
        d.nextStep();
        d.prevStep();
        d.nextStep();
      },
    };
    const { moved, jumped } = await converge(spec);
    expect(moved).not.toBe(jumped);
  });
});
