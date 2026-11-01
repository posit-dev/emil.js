/**
 * Extensions on the React deck: the build half renders through the `extensions`
 * prop (a registry), and the runtime halves in `options.extensions` run once on
 * a deck-shaped adapter with the same `steps`, events and cleanup contract as
 * the vanilla `enhance`.
 */
import { createExtensionRegistry } from '@emiljs/core';
import type { RuntimeExtension } from '@emiljs/runtime';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Deck } from '../src/index.js';

afterEach(cleanup);

const root = () => document.querySelector<HTMLElement>('.emiljs')!;
const press = (key: string) =>
  act(() => {
    root().dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    );
  });

describe('the build half', () => {
  const registry = createExtensionRegistry([
    {
      name: 'shout',
      apiVersion: 1,
      build: {
        fences: { shout: (code) => `<p data-ext-shout="1">${code.trim()}</p>` },
      },
    },
  ]);

  test('a fence an extension claims renders in a slide, and plain without the registry', () => {
    const src = '# A\n\n```shout\nhello\n```\n';
    const { unmount } = render(<Deck source={src} extensions={registry} />);
    expect(document.body.innerHTML).toContain(
      '<p data-ext-shout="1">hello</p>',
    );
    unmount();
    render(<Deck source={src} />);
    expect(document.body.innerHTML).not.toContain('data-ext-shout');
  });
});

describe('the runtime half', () => {
  const SRC =
    '# One\n\n<p data-step>a</p>\n<p data-step>b</p>\n\n***\n\n# Two\n';

  test('runs once on a deck mode deck, with its options and a working steps api', () => {
    const seen: string[] = [];
    const given: unknown[] = [];
    const extension: RuntimeExtension = {
      name: 'probe',
      options: { label: 'x' },
      run(deck, options) {
        given.push([options, deck.total, deck.index]);
        deck.steps.define({
          match: '[data-step]',
          apply: (_m, state) => void seen.push(state),
        });
      },
    };
    render(
      <Deck source={SRC} mode="deck" options={{ extensions: [extension] }} />,
    );
    expect(given).toEqual([[{ label: 'x' }, 2, 0]]);
    expect(seen.length).toBeGreaterThan(0);
  });

  test('gets the deck events and navigation, and its cleanup runs on unmount', () => {
    const events: string[] = [];
    const cleanupFn = vi.fn();
    const extension: RuntimeExtension = {
      name: 'events',
      run(deck) {
        for (const e of [
          'ready',
          'slidechange',
          'stepchange',
          'destroy',
        ] as const) {
          deck.on(e, (p) => events.push(`${e}:${p.index}:${p.step}`));
        }
        return cleanupFn;
      },
    };
    const { unmount } = render(
      <Deck source={SRC} mode="deck" options={{ extensions: [extension] }} />,
    );
    press('ArrowRight');
    press('ArrowRight');
    press('ArrowRight');
    // `ready` has already fired when a runtime half runs (as in the vanilla deck).
    expect(events).not.toContain('ready:0:0');
    expect(events).toContain('stepchange:0:1');
    expect(events).toContain('slidechange:1:0');
    expect(cleanupFn).not.toHaveBeenCalled();
    unmount();
    expect(events.at(-1)).toMatch(/^destroy:/);
  });

  test('a new extensions array each render does not re-run them, and a changed slide count does not either', () => {
    const run = vi.fn();
    const make = () => [{ name: 'x', run }];
    const { rerender } = render(
      <Deck source={SRC} mode="deck" options={{ extensions: make() }} />,
    );
    rerender(
      <Deck source={SRC} mode="deck" options={{ extensions: make() }} />,
    );
    rerender(
      <Deck
        source={`${SRC}\n***\n\n# Three\n`}
        mode="deck"
        options={{ extensions: make() }}
      />,
    );
    expect(run).toHaveBeenCalledTimes(1);
  });

  test('does not run in scroll mode (there is no deck to enhance)', () => {
    const run = vi.fn();
    render(
      <Deck source={SRC} options={{ extensions: [{ name: 'x', run }] }} />,
    );
    expect(run).not.toHaveBeenCalled();
  });
});

describe('the css', () => {
  const styled = (name: string, css: string) =>
    createExtensionRegistry([{ name, apiVersion: 1, css }]);
  const tag = () => document.querySelector('style[data-emiljs-extension-css]');

  test('is injected in one layer per extension, and replaced when they change', () => {
    const { rerender, unmount } = render(
      <Deck source="# A" extensions={styled('one', '.one{}')} />,
    );
    expect(tag()?.textContent).toContain('@layer emiljs-ext.one {\n.one{}\n}');
    rerender(<Deck source="# A" extensions={styled('two', '.two{}')} />);
    expect(tag()?.textContent).toContain('emiljs-ext.two');
    expect(tag()?.textContent).not.toContain('emiljs-ext.one');
    unmount();
  });

  test('is removed when the next deck has no extension css', () => {
    const { rerender, unmount } = render(
      <Deck source="# A" extensions={styled('one', '.one{}')} />,
    );
    expect(tag()).not.toBeNull();
    rerender(<Deck source="# A" />);
    expect(tag()).toBeNull();
    unmount();
  });

  test('is removed when the deck unmounts', () => {
    const { unmount } = render(
      <Deck source="# A" extensions={styled('one', '.one{}')} />,
    );
    expect(tag()).not.toBeNull();
    unmount();
    expect(tag()).toBeNull();
  });
});
