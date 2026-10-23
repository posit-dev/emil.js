/**
 * Undo/redo (issue #130). Every committed edit (`editSlide`, `editSlideConfig`,
 * `moveSlide` -- `moveBlock`/`insertBlock` funnel through `editSlide`) pushes
 * one undo checkpoint and clears the redo stack, so `undo`/`redo` on
 * `useEmilDeck()` and the Ctrl/Cmd+Z / Shift+Ctrl/Cmd+Z shortcuts work
 * uniformly across every edit path.
 */
import { parse, serialize } from '@emiljs/core';
import type { Deck as DeckModel } from '@emiljs/core';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Deck, useEmilDeck } from '../src/index.js';

afterEach(cleanup);

const SRC = `# One\n\ntext one\n\n***\n\n# Two\n\ntext two\n`;

/** A descendant that captures the deck context so a test can drive edits. */
let ctx: ReturnType<typeof useEmilDeck> | null = null;
function Capture(): null {
  ctx = useEmilDeck();
  return null;
}

function root(): HTMLElement {
  const el = document.querySelector<HTMLElement>('.emiljs');
  if (!el) throw new Error('no .emiljs container');
  return el;
}

describe('canUndo/canRedo', () => {
  test('both start false, canUndo flips true after one committed edit', () => {
    render(
      <Deck source={SRC}>
        <Capture />
      </Deck>,
    );
    expect(ctx!.canUndo).toBe(false);
    expect(ctx!.canRedo).toBe(false);

    act(() => ctx!.editSlide(0, '# One edited\n\ntext one'));

    expect(ctx!.canUndo).toBe(true);
    expect(ctx!.canRedo).toBe(false);
  });

  test('undo() with an empty stack is a no-op', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <Capture />
      </Deck>,
    );
    act(() => ctx!.undo());
    expect(onChange).not.toHaveBeenCalled();
    expect(ctx!.canUndo).toBe(false);
  });

  test('redo() with an empty stack is a no-op', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <Capture />
      </Deck>,
    );
    act(() => ctx!.redo());
    expect(onChange).not.toHaveBeenCalled();
    expect(ctx!.canRedo).toBe(false);
  });
});

describe('undo/redo round-trip', () => {
  test('undo restores the prior deck and flips canRedo true; redo replays the edit', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(
      <Deck source={SRC} onChange={onChange}>
        <Capture />
      </Deck>,
    );
    const original = parse(SRC).slides[0]!.source;

    act(() => ctx!.editSlide(0, '# One edited\n\ntext one'));
    expect(ctx!.deck.slides[0]!.source).toBe('# One edited\n\ntext one');

    act(() => ctx!.undo());
    expect(ctx!.deck.slides[0]!.source).toBe(original);
    expect(ctx!.canUndo).toBe(false);
    expect(ctx!.canRedo).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        slides: expect.arrayContaining([
          expect.objectContaining({ source: original }),
        ]),
      }),
    );

    act(() => ctx!.redo());
    expect(ctx!.deck.slides[0]!.source).toBe('# One edited\n\ntext one');
    expect(ctx!.canUndo).toBe(true);
    expect(ctx!.canRedo).toBe(false);
  });

  test('multiple edits undo in reverse order (LIFO)', () => {
    render(
      <Deck source={SRC}>
        <Capture />
      </Deck>,
    );
    const original = parse(SRC).slides[0]!.source;

    act(() => ctx!.editSlide(0, '# Edit 1'));
    act(() => ctx!.editSlide(0, '# Edit 2'));
    act(() => ctx!.editSlide(0, '# Edit 3'));
    expect(ctx!.deck.slides[0]!.source).toBe('# Edit 3');

    act(() => ctx!.undo());
    expect(ctx!.deck.slides[0]!.source).toBe('# Edit 2');
    act(() => ctx!.undo());
    expect(ctx!.deck.slides[0]!.source).toBe('# Edit 1');
    act(() => ctx!.undo());
    expect(ctx!.deck.slides[0]!.source).toBe(original);
    expect(ctx!.canUndo).toBe(false);

    act(() => ctx!.redo());
    expect(ctx!.deck.slides[0]!.source).toBe('# Edit 1');
    act(() => ctx!.redo());
    expect(ctx!.deck.slides[0]!.source).toBe('# Edit 2');
    act(() => ctx!.redo());
    expect(ctx!.deck.slides[0]!.source).toBe('# Edit 3');
    expect(ctx!.canRedo).toBe(false);
  });

  test('a fresh edit after undo prunes the redo stack (undo-tree truncation)', () => {
    render(
      <Deck source={SRC}>
        <Capture />
      </Deck>,
    );

    act(() => ctx!.editSlide(0, '# Edit 1'));
    act(() => ctx!.editSlide(0, '# Edit 2'));
    act(() => ctx!.undo());
    expect(ctx!.canRedo).toBe(true);

    act(() => ctx!.editSlide(0, '# Branch'));
    expect(ctx!.canRedo).toBe(false);

    act(() => ctx!.undo());
    expect(ctx!.deck.slides[0]!.source).toBe('# Edit 1');
    // '# Edit 2' is gone -- superseded by the '# Branch' edit, not reachable.
    act(() => ctx!.redo());
    expect(ctx!.deck.slides[0]!.source).toBe('# Branch');
    expect(ctx!.canRedo).toBe(false);
  });

  test('undo/redo works uniformly across editSlide, editSlideConfig, and moveSlide', () => {
    render(
      <Deck source={SRC}>
        <Capture />
      </Deck>,
    );

    act(() => ctx!.editSlide(0, '# One edited\n\ntext one'));
    act(() => ctx!.editSlideConfig(1, { class: 'highlight' }));
    act(() => ctx!.moveSlide(0, 1));

    expect(ctx!.deck.slides.map((s) => s.source)).toEqual([
      '# Two\n\ntext two',
      '# One edited\n\ntext one',
    ]);

    act(() => ctx!.undo()); // undoes moveSlide
    expect(ctx!.deck.slides[0]!.source).toBe('# One edited\n\ntext one');
    act(() => ctx!.undo()); // undoes editSlideConfig
    expect(ctx!.deck.slides[1]!.config.class).toEqual([]);
    act(() => ctx!.undo()); // undoes editSlide
    expect(ctx!.deck.slides[0]!.source).toBe(parse(SRC).slides[0]!.source);
    expect(ctx!.canUndo).toBe(false);
  });

  test('undo payload round-trips through serialize, same as a forward edit', () => {
    render(
      <Deck source={SRC}>
        <Capture />
      </Deck>,
    );
    act(() => ctx!.editSlide(0, '# One edited\n\ntext one'));
    act(() => ctx!.undo());
    const text = serialize(ctx!.deck);
    expect(serialize(parse(text))).toBe(text);
  });
});

describe('external source replacement resets history', () => {
  test('changing the source prop identity clears both stacks', () => {
    const first = parse(SRC);
    const { rerender } = render(
      <Deck source={first}>
        <Capture />
      </Deck>,
    );

    act(() => ctx!.editSlide(0, '# One edited\n\ntext one'));
    expect(ctx!.canUndo).toBe(true);

    const second = parse('# Fresh\n\nbrand new');
    rerender(
      <Deck source={second}>
        <Capture />
      </Deck>,
    );

    expect(ctx!.canUndo).toBe(false);
    expect(ctx!.canRedo).toBe(false);
    act(() => ctx!.undo());
    expect(ctx!.deck.slides[0]!.source).toBe('# Fresh\n\nbrand new');
  });
});

describe('keyboard shortcuts', () => {
  function keydown(
    key: string,
    opts: { meta?: boolean; ctrl?: boolean; shift?: boolean } = {},
  ): void {
    fireEvent.keyDown(root(), {
      key,
      metaKey: opts.meta ?? false,
      ctrlKey: opts.ctrl ?? false,
      shiftKey: opts.shift ?? false,
    });
  }

  test('Ctrl/Cmd+Z undoes, Shift+Ctrl/Cmd+Z redoes', () => {
    render(
      <Deck source={SRC}>
        <Capture />
      </Deck>,
    );
    const original = parse(SRC).slides[0]!.source;

    act(() => ctx!.editSlide(0, '# One edited\n\ntext one'));
    expect(ctx!.deck.slides[0]!.source).toBe('# One edited\n\ntext one');

    act(() => keydown('z', { meta: true }));
    expect(ctx!.deck.slides[0]!.source).toBe(original);

    act(() => keydown('z', { meta: true, shift: true }));
    expect(ctx!.deck.slides[0]!.source).toBe('# One edited\n\ntext one');

    // ctrlKey variant (non-Mac) works too.
    act(() => keydown('z', { ctrl: true }));
    expect(ctx!.deck.slides[0]!.source).toBe(original);
  });

  test('plain "z" with no modifier does nothing', () => {
    render(
      <Deck source={SRC}>
        <Capture />
      </Deck>,
    );
    act(() => ctx!.editSlide(0, '# One edited\n\ntext one'));
    act(() => keydown('z'));
    expect(ctx!.deck.slides[0]!.source).toBe('# One edited\n\ntext one');
  });

  test('Ctrl/Cmd+Z is ignored while focus is inside a contentEditable/form field', () => {
    render(
      <Deck source={SRC}>
        <Capture />
        <input data-testid="field" defaultValue="untouched" />
      </Deck>,
    );
    act(() => ctx!.editSlide(0, '# One edited\n\ntext one'));

    const input = document.querySelector('input')!;
    fireEvent.keyDown(input, { key: 'z', metaKey: true });

    // The deck's own undo stack must not have been consumed.
    expect(ctx!.deck.slides[0]!.source).toBe('# One edited\n\ntext one');
    expect(ctx!.canUndo).toBe(true);
    act(() => ctx!.undo());
    expect(ctx!.deck.slides[0]!.source).toBe(parse(SRC).slides[0]!.source);
  });
});

describe('editSlide coalesceKey (issue #374)', () => {
  test('edits sharing a key share one undo step; a different key starts a new one', () => {
    render(
      <Deck source={SRC}>
        <Capture />
      </Deck>,
    );
    act(() => ctx!.editSlide(0, '# One a', { coalesceKey: 'nudge' }));
    act(() => ctx!.editSlide(0, '# One ab', { coalesceKey: 'nudge' }));
    act(() => ctx!.undo());
    expect(ctx!.deck.slides[0]!.source).toBe('# One\n\ntext one');
    expect(ctx!.canUndo).toBe(false);

    act(() => ctx!.editSlide(0, '# One a', { coalesceKey: 'nudge' }));
    act(() => ctx!.editSlide(0, '# One ab'));
    act(() => ctx!.undo());
    expect(ctx!.deck.slides[0]!.source).toBe('# One a');
  });
});
