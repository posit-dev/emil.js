/**
 * `editDocConfig` (issue #223): the document-scope counterpart to
 * `editSlideConfig` -- a patch merges into `deck.frontmatter`, round-trips
 * through `serialize`/`parse`, and funnels through the same undo/redo +
 * `onChange` seam as every other committed edit.
 */
import { parse, serialize } from '@emiljs/core';
import type { Deck as DeckModel } from '@emiljs/core';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Deck, useEmilDeck } from '../src/index.js';

afterEach(cleanup);

const SRC = `# One\n\ntext one\n\n***\n\n# Two\n\ntext two\n`;

let ctx: ReturnType<typeof useEmilDeck> | null = null;
function Capture(): null {
  ctx = useEmilDeck();
  return null;
}

describe('editDocConfig', () => {
  test('merges a style patch onto document frontmatter and live-previews via the container', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(
      <Deck source={SRC} onChange={onChange}>
        <Capture />
      </Deck>,
    );

    act(() => ctx!.editDocConfig({ style: { bg: '#112233' } }));

    expect(ctx!.deck.frontmatter.style).toEqual({ bg: '#112233' });
    const root = document.querySelector<HTMLElement>('.emiljs')!;
    expect(root.style.getPropertyValue('--emiljs-bg')).toBe('#112233');
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  test('a second single-key style patch merges rather than clobbering the first', () => {
    render(
      <Deck source={SRC}>
        <Capture />
      </Deck>,
    );

    act(() => ctx!.editDocConfig({ style: { bg: '#112233' } }));
    act(() =>
      ctx!.editDocConfig({
        style: { ...ctx!.deck.frontmatter.style, fg: '#ffffff' },
      }),
    );

    expect(ctx!.deck.frontmatter.style).toEqual({
      bg: '#112233',
      fg: '#ffffff',
    });
  });

  test('a key set to undefined removes it', () => {
    render(
      <Deck source={SRC}>
        <Capture />
      </Deck>,
    );

    act(() => ctx!.editDocConfig({ theme: 'dark' }));
    expect(ctx!.deck.frontmatter.theme).toBe('dark');

    act(() => ctx!.editDocConfig({ theme: undefined }));
    expect(ctx!.deck.frontmatter.theme).toBeUndefined();
  });

  test('write-back round-trips losslessly through serialize/parse', () => {
    let latest = parse(SRC);
    render(
      <Deck source={SRC} onChange={(d) => (latest = d)}>
        <Capture />
      </Deck>,
    );

    act(() => ctx!.editDocConfig({ theme: 'dark', style: { bg: 'red' } }));

    const text = serialize(latest);
    expect(text).toMatch(/theme: dark/);
    expect(serialize(parse(text))).toBe(text);
  });

  test('participates in the same undo/redo stack as editSlideConfig', () => {
    render(
      <Deck source={SRC}>
        <Capture />
      </Deck>,
    );

    act(() => ctx!.editDocConfig({ theme: 'dark' }));
    expect(ctx!.canUndo).toBe(true);

    act(() => ctx!.undo());
    expect(ctx!.deck.frontmatter.theme).toBeUndefined();
    expect(ctx!.canRedo).toBe(true);

    act(() => ctx!.redo());
    expect(ctx!.deck.frontmatter.theme).toBe('dark');
  });
});
