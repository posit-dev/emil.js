/**
 * Live-edit reconciliation (react.md §4 M4.c). Editing one slide's content must
 * reconcile *only* that slide's subtree (no remount of siblings), and the
 * `onChange` payload must be a `Deck` that `@emiljs/core.serialize` round-trips.
 *
 * Subtree isolation is proven structurally: we stamp a sentinel directly on an
 * unedited slide's DOM node, trigger an edit elsewhere, and assert the node
 * (and its sentinel) survive — i.e. React updated in place rather than
 * recreating the subtree. The memoized `Slide` (M4.b) is what makes this hold:
 * unchanged slides keep referential identity across a structural edit.
 */
import { parse, serialize } from '@emiljs/core';
import type { Deck as DeckModel } from '@emiljs/core';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Deck, useEmilDeck } from '../src/index.js';

afterEach(cleanup);

const SRC = `# One\n\ntext one\n\n***\n\n# Two\n\ntext two\n\n***\n\n# Three\n\ntext three\n`;

function sections(): HTMLElement[] {
  const root = document.querySelector<HTMLElement>('.emiljs');
  if (!root) throw new Error('no .emiljs container');
  return Array.from(root.querySelectorAll<HTMLElement>('section.slide'));
}

/** A descendant that captures the deck context so a test can drive edits. */
let ctx: ReturnType<typeof useEmilDeck> | null = null;
function Capture(): null {
  ctx = useEmilDeck();
  return null;
}

describe('subtree isolation', () => {
  test('editing one slide preserves the sibling DOM nodes (in-place reconcile)', () => {
    render(
      <Deck source={SRC}>
        <Capture />
      </Deck>,
    );

    const before = sections();
    expect(before).toHaveLength(3);
    // Stamp sentinels on the DOM nodes we expect to survive untouched.
    before[1]!.dataset.sentinel = 'keep-1';
    before[2]!.dataset.sentinel = 'keep-2';
    const node0 = before[0]!;

    act(() => ctx!.editSlide(0, '# One edited\n\nnew body'));

    const after = sections();
    // Siblings are the same DOM nodes, sentinels intact -> not remounted.
    expect(after[1]).toBe(before[1]);
    expect(after[2]).toBe(before[2]);
    expect(after[1]!.dataset.sentinel).toBe('keep-1');
    expect(after[2]!.dataset.sentinel).toBe('keep-2');
    // The edited slide reconciled in place (same <section>, new content).
    expect(after[0]).toBe(node0);
    expect(after[0]!.querySelector('h1')!.textContent).toBe('One edited');
    expect(after[0]!.textContent).toContain('new body');
  });
});

describe('onChange round-trips through serialize', () => {
  test('editSlide surfaces a Deck whose serialization re-parses identically', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(
      <Deck source={SRC} onChange={onChange}>
        <Capture />
      </Deck>,
    );

    act(() => ctx!.editSlide(1, '# Two edited\n\nrewritten'));

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides[1]!.source).toBe('# Two edited\n\nrewritten');
    // Untouched slides keep identity in the payload (structural update).
    expect(next.slides[0]!.source).toBe(parse(SRC).slides[0]!.source);

    // The payload is valid source that round-trips (serialize∘parse idempotent).
    const text = serialize(next);
    expect(serialize(parse(text))).toBe(text);
    expect(text).toContain('# Two edited');
  });

  test('a no-op edit (same source) does not fire onChange', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <Capture />
      </Deck>,
    );
    const original = parse(SRC).slides[0]!.source;
    act(() => ctx!.editSlide(0, original));
    expect(onChange).not.toHaveBeenCalled();
  });

  test("editSlide recomputes the edited slide's block anchors, not just its source", () => {
    // Regression: a stale `blocks` line-range map after one edit would make
    // a *second* edit to the same slide (e.g. @emiljs/editor's
    // DragResizeOverlay/BlockTextEditor splicing against `slide.blocks`)
    // corrupt the source, since it'd slice against pre-edit line numbers.
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(
      <Deck source={SRC} onChange={onChange}>
        <Capture />
      </Deck>,
    );

    act(() => ctx!.editSlide(0, '# One\n\nline one\nline two'));
    const afterFirstEdit = onChange.mock.calls[0]![0];
    expect(afterFirstEdit.slides[0]!.blocks).toEqual(
      parse(afterFirstEdit.slides[0]!.source).slides[0]!.blocks,
    );
  });
});

describe('editSlideConfig write-back', () => {
  test('a property edit writes a class/variant/token edit and produces a minimal source diff', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(
      <Deck source={SRC} onChange={onChange}>
        <Capture />
      </Deck>,
    );

    act(() =>
      ctx!.editSlideConfig(1, { class: 'highlight', variant: 'focus' }),
    );

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides[1]!.config.class).toEqual(['highlight']);
    expect(next.slides[1]!.config.variant).toEqual(['focus']);
    // Unedited slides are untouched content-wise.
    expect(next.slides[0]!.source).toBe(parse(SRC).slides[0]!.source);
    expect(next.slides[2]!.source).toBe(parse(SRC).slides[2]!.source);

    // Write-back is a class/variant edit, not ad-hoc inline CSS.
    const text = serialize(next);
    expect(text).toContain('class: highlight');
    expect(text).toContain('variant: focus');
    expect(text).not.toContain('style:');
    // The diff touches only slide 2's frontmatter block, and it round-trips.
    expect(serialize(parse(text))).toBe(text);

    // The rendered DOM reflects the edit.
    expect(sections()[1]!.className).toContain('highlight');
    expect(sections()[1]!.dataset.variant).toBe('focus');
  });

  test('a patch key set to undefined removes it from frontmatter', () => {
    const withClass = `---\n---\n\n---\nclass: draft\n---\n\n# One\n\ntext\n`;
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(
      <Deck source={withClass} onChange={onChange}>
        <Capture />
      </Deck>,
    );

    act(() => ctx!.editSlideConfig(0, { class: undefined }));

    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0]!.frontmatter).toBeNull();
    expect(next.slides[0]!.config.class).toEqual([]);
  });
});

describe('moveSlide write-back', () => {
  test('reorders slides and writes back through serialize', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(
      <Deck source={SRC} onChange={onChange}>
        <Capture />
      </Deck>,
    );

    act(() => ctx!.moveSlide(0, 2));

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides.map((s) => s.source)).toEqual([
      parse(SRC).slides[1]!.source,
      parse(SRC).slides[2]!.source,
      parse(SRC).slides[0]!.source,
    ]);
    // Positional ids reflect the new order.
    expect(next.slides.map((s) => s.id)).toEqual(['s1', 's2', 's3']);
    // The DOM reflects the new order too.
    expect(sections()[0]!.querySelector('h1')!.textContent).toBe('Two');
    expect(sections()[2]!.querySelector('h1')!.textContent).toBe('One');

    const text = serialize(next);
    expect(serialize(parse(text))).toBe(text);
  });

  test('keeps focus on the same slide, not the same position, when it is displaced by the move', () => {
    // Regression: focused on the last slide (Three) and swapping the two
    // slides above it (Two/Three) used to leave `index` at 2, which after the
    // reorder now points at whatever slide landed there -- the viewer ended
    // up looking at a different slide than the one they were on.
    render(
      <Deck source={SRC}>
        <Capture />
      </Deck>,
    );

    act(() => ctx!.go(2)); // Focus "Three".
    expect(ctx!.index).toBe(2);

    act(() => ctx!.moveSlide(1, 2)); // Swap Two and Three.

    // "Three" moved to index 1; focus follows it there, not stays at 2.
    expect(ctx!.index).toBe(1);
    expect(ctx!.deck.slides[ctx!.index]!.source.trim()).toContain('# Three');
    expect(sections()[ctx!.index]!.querySelector('h1')!.textContent).toBe(
      'Three',
    );
  });

  test('a no-op move (equal or out-of-range indices) does not fire onChange', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <Capture />
      </Deck>,
    );

    act(() => ctx!.moveSlide(1, 1));
    act(() => ctx!.moveSlide(0, 99));
    act(() => ctx!.moveSlide(-1, 0));

    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('insertSlideAfter write-back (issue #271)', () => {
  test('inserts a new slide and writes back through serialize', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(
      <Deck source={SRC} onChange={onChange}>
        <Capture />
      </Deck>,
    );

    act(() => ctx!.insertSlideAfter(0, { variant: 'section' }, '# Inserted\n'));

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides.map((s) => s.source.trim())).toEqual([
      '# One\n\ntext one',
      '# Inserted',
      '# Two\n\ntext two',
      '# Three\n\ntext three',
    ]);
    // Positional ids reflect the new slide.
    expect(next.slides.map((s) => s.id)).toEqual(['s1', 's2', 's3', 's4']);
    // The cascaded config on the inserted slide resolved correctly.
    expect(next.slides[1]!.config.variant).toEqual(['section']);
    // Focus lands on the newly inserted slide.
    expect(ctx!.index).toBe(1);
    // The DOM reflects the new slide.
    expect(sections()).toHaveLength(4);
    expect(sections()[1]!.querySelector('h1')!.textContent).toBe('Inserted');

    const text = serialize(next);
    expect(serialize(parse(text))).toBe(text);
  });

  test('regression: inserting after the last slide still lands focus on it, not slide 1', () => {
    // The target index (old total, i.e. one past the last valid index) is
    // out of range against the *pre-insert* deck -- `controller.go` must not
    // run until the post-insert render's controller (with the grown total)
    // exists, or this index gets clamped and focus snaps back to the start.
    render(
      <Deck source={SRC}>
        <Capture />
      </Deck>,
    );

    act(() => ctx!.insertSlideAfter(2, null, '# Four\n'));

    expect(ctx!.index).toBe(3);
    expect(sections()[3]!.querySelector('h1')!.textContent).toBe('Four');
  });

  test('is a no-op for an out-of-range afterIndex', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <Capture />
      </Deck>,
    );

    act(() => ctx!.insertSlideAfter(-1, null, '# X\n'));
    act(() => ctx!.insertSlideAfter(99, null, '# X\n'));

    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('duplicateSlide / removeSlide write-back (issue #126)', () => {
  test('duplicateSlide inserts a copy after the original and focuses it', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(
      <Deck source={SRC} onChange={onChange}>
        <Capture />
      </Deck>,
    );

    act(() => ctx!.duplicateSlide(1));

    const next = onChange.mock.calls[0]![0];
    expect(next.slides.map((s) => s.source.trim())).toEqual([
      '# One\n\ntext one',
      '# Two\n\ntext two',
      '# Two\n\ntext two',
      '# Three\n\ntext three',
    ]);
    expect(next.slides.map((s) => s.id)).toEqual(['s1', 's2', 's3', 's4']);
    expect(ctx!.index).toBe(2);
    expect(sections()).toHaveLength(4);
  });

  test('removeSlide removes the slide and keeps focus in range', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(
      <Deck source={SRC} onChange={onChange}>
        <Capture />
      </Deck>,
    );

    act(() => ctx!.go(2));
    act(() => ctx!.removeSlide(2));

    const next = onChange.mock.calls[0]![0];
    expect(next.slides.map((s) => s.id)).toEqual(['s1', 's2']);
    expect(ctx!.index).toBe(1);
    expect(sections()).toHaveLength(2);
    const text = serialize(next);
    expect(serialize(parse(text))).toBe(text);
  });

  test('removing an earlier slide keeps the viewer on the same slide', () => {
    render(
      <Deck source={SRC}>
        <Capture />
      </Deck>,
    );

    act(() => ctx!.go(2));
    act(() => ctx!.removeSlide(0));

    expect(ctx!.index).toBe(1);
    expect(sections()[1]!.querySelector('h1')!.textContent).toBe('Three');
  });

  test('removeSlide is undoable, and a no-op for the only slide', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC}>
        <Capture />
      </Deck>,
    );
    act(() => ctx!.removeSlide(1));
    expect(sections()).toHaveLength(2);
    act(() => ctx!.undo());
    expect(sections()).toHaveLength(3);

    cleanup();
    render(
      <Deck source={'# Solo\n'} onChange={onChange}>
        <Capture />
      </Deck>,
    );
    act(() => ctx!.removeSlide(0));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('moveBlock write-back', () => {
  test('reorders blocks within a slide and writes back through editSlide', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(
      <Deck source={SRC} onChange={onChange}>
        <Capture />
      </Deck>,
    );

    act(() => ctx!.moveBlock(0, 0, 1)); // Swap "# One" and "text one".

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0]!.blocks).toHaveLength(2);
    expect(sections()[0]!.textContent).toContain('text one');
    expect(sections()[0]!.querySelector('h1')!.textContent).toBe('One');

    const text = serialize(next);
    expect(serialize(parse(text))).toBe(text);
  });

  test('a no-op move (equal or out-of-range indices) does not fire onChange', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <Capture />
      </Deck>,
    );

    act(() => ctx!.moveBlock(0, 0, 0));
    act(() => ctx!.moveBlock(0, 0, 99));
    act(() => ctx!.moveBlock(0, -1, 0));
    act(() => ctx!.moveBlock(99, 0, 1));

    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('removeBlock write-back', () => {
  test('removes a block within a slide and writes back through editSlide', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(
      <Deck source={SRC} onChange={onChange}>
        <Capture />
      </Deck>,
    );

    act(() => ctx!.removeBlock(0, 1)); // Remove "text one", leaving just the heading.

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0]!.blocks).toHaveLength(1);
    expect(sections()[0]!.textContent).not.toContain('text one');
    expect(sections()[0]!.querySelector('h1')!.textContent).toBe('One');

    const text = serialize(next);
    expect(serialize(parse(text))).toBe(text);
  });

  test('a no-op removal (negative or out-of-range index) does not fire onChange', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <Capture />
      </Deck>,
    );

    act(() => ctx!.removeBlock(0, -1));
    act(() => ctx!.removeBlock(0, 99));
    act(() => ctx!.removeBlock(99, 0));

    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('external source replacement', () => {
  test('re-seeds when the source prop identity changes', () => {
    const first = parse(SRC);
    const { rerender } = render(<Deck source={first} />);
    expect(sections()[0]!.querySelector('h1')!.textContent).toBe('One');

    const second = parse('# Fresh\n\nbrand new');
    rerender(<Deck source={second} />);
    expect(sections()).toHaveLength(1);
    expect(sections()[0]!.querySelector('h1')!.textContent).toBe('Fresh');
  });
});
