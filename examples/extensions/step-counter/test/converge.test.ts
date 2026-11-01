import { afterEach, describe, expect, test } from 'vitest';
import { converge, snapshotAttrs } from '@emiljs/runtime/testing';
import type { EmilDeck } from '@emiljs/runtime';
import stepCounter from '../runtime.js';

afterEach(() => {
  document.body.innerHTML = '';
  history.replaceState(null, '', '/');
});

/** A deck in the shape the contract emits (SPEC A22): ids, the current marker, a live region. */
const build = (): HTMLElement => {
  document.body.innerHTML = `
    <div class="emiljs" data-mode="scroll" lang="en" dir="ltr" tabindex="0">
      <div class="emiljs-live" aria-live="polite" aria-atomic="true"></div>
      <section class="slide" id="s1" data-emiljs-current aria-roledescription="slide" aria-label="Slide 1 of 2">
        <div class="emiljs-surface">
          <p data-step-counter>Step 0 of 3</p>
          <ul>
            <li data-step class="counted">First</li>
            <li data-step class="counted">Second</li>
            <li data-step class="counted">Third</li>
          </ul>
        </div>
      </section>
      <section class="slide" id="s2" aria-roledescription="slide" aria-label="Slide 2 of 2"><div class="emiljs-surface"><p>Two</p></div></section>
    </div>`;
  return document.querySelector<HTMLElement>('.emiljs')!;
};

const scenarios: Array<[string, (d: EmilDeck) => void]> = [
  [
    'all the way forward, then all the way back',
    (d) => {
      for (let i = 0; i < 4; i++) d.nextStep();
      for (let i = 0; i < 4; i++) d.prevStep();
    },
  ],
  [
    'interrupted, away and back',
    (d) => {
      d.nextStep();
      d.nextStep();
      d.prevStep();
      d.next();
      d.prev();
      d.nextStep();
    },
  ],
  [
    'out on the last step',
    (d) => {
      for (let i = 0; i < 3; i++) d.nextStep();
    },
  ],
];

describe('step-counter is an absolute function of the step', () => {
  test.each(scenarios)(
    '%s ends where a jump there does',
    async (_name, moves) => {
      const { moved, jumped } = await converge({
        build,
        setup: (deck) => void stepCounter(deck, {}),
        observe: (root) =>
          snapshotAttrs(root, ['data-counted']) +
          '|' +
          root.querySelector('[data-step-counter]')!.textContent,
        moves,
      });
      expect(moved).toBe(jumped);
    },
  );

  test('the count follows the steps, and the label is an option', async () => {
    const root = build();
    const { enhance } = await import('@emiljs/runtime');
    const deck = enhance(root, { instant: true });
    stepCounter(deck, { label: 'Item' });
    await deck.steps.idle();
    const text = () => root.querySelector('[data-step-counter]')!.textContent;
    expect(text()).toBe('Item 0 of 3');
    deck.nextStep();
    deck.nextStep();
    await deck.steps.idle();
    expect(text()).toBe('Item 2 of 3');
    deck.prevStep();
    await deck.steps.idle();
    expect(text()).toBe('Item 1 of 3');
    deck.destroy();
  });
});
