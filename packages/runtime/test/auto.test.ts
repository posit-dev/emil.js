import { afterEach, describe, expect, test, vi } from 'vitest';
import type { RuntimeExtension } from '../src/extensions.js';
import { cleanup, makeDeck } from './support.js';

afterEach(() => {
  cleanup();
  delete window.__EMILJS_EXTENSIONS__;
  history.replaceState(null, '', '/');
  vi.resetModules();
});

/** The auto entry enhances on import, so build the deck first and import after. */
async function runAuto(): Promise<void> {
  await import('../src/auto.js');
}

describe('auto entry runs the page extensions', () => {
  test('enhances the deck with no extensions registered', async () => {
    const root = makeDeck({ count: 2, steps: { 0: 1 } });
    await runAuto();
    expect(root.getAttribute('data-mode')).toBe('deck');
  });

  test('runs each registered runtime half once per deck, with its options, and can define a step behavior', async () => {
    const root = makeDeck({ count: 2, steps: { 0: 1 } });
    const seen: string[] = [];
    const given: unknown[] = [];
    const extension: RuntimeExtension = {
      name: 'probe',
      options: { label: 'x' },
      run(deck, options) {
        given.push(options);
        deck.steps.define({
          match: '[data-step]',
          apply(_m, state) {
            seen.push(state);
          },
        });
      },
    };
    window.__EMILJS_EXTENSIONS__ = [extension];
    await runAuto();
    expect(root.getAttribute('data-mode')).toBe('deck');
    expect(given).toEqual([{ label: 'x' }]);
    expect(seen).toEqual(['before']);
  });
});
