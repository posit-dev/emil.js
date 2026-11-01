import { afterEach, describe, expect, test, vi } from 'vitest';
import { enhance } from '../src/deck.js';
import type { RuntimeExtension } from '../src/extensions.js';
import { cleanup, makeDeck } from './support.js';

afterEach(cleanup);

describe('enhance({ extensions })', () => {
  test('runs each runtime half after the deck is enhanced, in order, with its options', () => {
    const root = makeDeck({ count: 2 });
    const calls: string[] = [];
    const ext = (name: string): RuntimeExtension => ({
      name,
      options: { name },
      run(deck, options) {
        calls.push(`${name}:${String(options.name)}:${deck.total}`);
      },
    });
    enhance(root, { extensions: [ext('a'), ext('b')] });
    expect(calls).toEqual(['a:a:2', 'b:b:2']);
    expect(root.getAttribute('data-mode')).toBe('deck');
  });

  test('each deck gets its own copy of the options', () => {
    const options = { n: 1 };
    const seen: Array<Record<string, unknown>> = [];
    const onEntry: unknown[] = [];
    const extensions: RuntimeExtension[] = [
      {
        name: 'o',
        options,
        run(_deck, o) {
          onEntry.push(o.n);
          seen.push(o);
          o.n = 99;
        },
      },
    ];
    enhance(makeDeck({ count: 2 }), { extensions });
    enhance(makeDeck({ count: 2 }), { extensions });
    expect(seen[0]).not.toBe(seen[1]);
    expect(onEntry).toEqual([1, 1]);
    expect(options.n).toBe(1);
  });

  test('a cleanup function runs when the deck is destroyed', () => {
    const root = makeDeck({ count: 2 });
    const cleaned = vi.fn();
    const deck = enhance(root, {
      extensions: [{ name: 'c', run: () => cleaned }],
    });
    expect(cleaned).not.toHaveBeenCalled();
    deck.destroy();
    expect(cleaned).toHaveBeenCalledTimes(1);
  });

  test('one that throws is reported by name and the rest still run', () => {
    const root = makeDeck({ count: 2 });
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ran = vi.fn();
    enhance(root, {
      extensions: [
        {
          name: 'bad',
          run() {
            throw new Error('boom');
          },
        },
        { name: 'good', run: ran },
      ],
    });
    expect(ran).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0]![0]).toContain('extension "bad" failed');
    error.mockRestore();
  });

  test('an extension can define a step behavior through deck.steps', () => {
    const root = makeDeck({ count: 2, steps: { 0: 2 } });
    const states: string[] = [];
    const deck = enhance(root, {
      extensions: [
        {
          name: 'steps',
          run(d) {
            d.steps.define({
              match: '[data-step]',
              apply: (_m, state) => void states.push(state),
            });
          },
        },
      ],
    });
    deck.nextStep();
    expect(states.length).toBeGreaterThan(0);
  });
});
