import { afterEach, describe, expect, test, vi } from 'vitest';
import type { EmilDeck } from '../src/types.js';
import { cleanup, makeDeck } from './support.js';

afterEach(() => {
  cleanup();
  delete window.__EMILJS_DECKS__;
  history.replaceState(null, '', '/');
  vi.resetModules();
});

/** The auto entry enhances on import, so build the deck first and import after. */
async function runAuto(): Promise<void> {
  await import('../src/auto.js');
}

describe('auto entry exposes the decks it enhanced', () => {
  test('lists each deck on window.__EMILJS_DECKS__ and announces it on its container', async () => {
    const root = makeDeck({ count: 2, steps: { 0: 1 } });
    const announced: EmilDeck[] = [];
    root.addEventListener('emiljs:deck', (e) =>
      announced.push((e as CustomEvent<EmilDeck>).detail),
    );
    await runAuto();
    expect(window.__EMILJS_DECKS__).toHaveLength(1);
    expect(announced).toEqual(window.__EMILJS_DECKS__);
    expect(root.getAttribute('data-mode')).toBe('deck');
  });

  test('a page script can define a step behavior on it', async () => {
    const root = makeDeck({ count: 2, steps: { 0: 1 } });
    await runAuto();
    const seen: string[] = [];
    window.__EMILJS_DECKS__![0]!.steps.define({
      match: '[data-step]',
      apply(_m, state) {
        seen.push(state);
      },
    });
    expect(seen).toEqual(['before']);
    window.__EMILJS_DECKS__![0]!.nextStep();
    expect(seen).toEqual(['before', 'current']);
  });
});
