/**
 * Issue #142 acceptance (editor-app UI): the notes pane edits the current
 * slide's `::: notes` block, committing on blur as one undoable edit, and keeps
 * its typing away from the deck's own key handling.
 */
import { useState } from 'react';
import type { Deck as DeckModel } from '@emiljs/core';
import { Deck, useEmilDeck } from '@emiljs/react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { NotesPane } from '../src/NotesPane.js';

afterEach(cleanup);

const SRC = `# One\n\n::: notes\nOld notes.\n:::\n\n***\n\n# Two\n`;

let ctx: ReturnType<typeof useEmilDeck> | null = null;
function Capture(): null {
  ctx = useEmilDeck();
  return null;
}

function Harness({
  source = SRC,
  onChange,
}: {
  source?: string;
  onChange?: (deck: DeckModel) => void;
}): React.JSX.Element {
  const [notesEl, setNotesEl] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <div ref={setNotesEl} />
      <Deck source={source} onChange={onChange}>
        <Capture />
        <NotesPane notesEl={notesEl} />
      </Deck>
    </>
  );
}

const box = () => screen.getByRole('textbox') as HTMLTextAreaElement;

describe('NotesPane', () => {
  test('starts collapsed, even when the slide has notes', () => {
    render(<Harness />);
    const pane = box().closest('details')!;
    expect(pane.open).toBe(false);
    // Following the slide must not reopen it.
    act(() => ctx!.go(1));
    expect(pane.open).toBe(false);
  });

  test("shows the current slide's notes and follows the slide", () => {
    render(<Harness />);
    expect(box().value).toBe('Old notes.');
    expect(box().getAttribute('aria-label')).toBe('Speaker notes for slide 1');

    act(() => ctx!.go(1));
    expect(box().value).toBe('');
    expect(box().getAttribute('aria-label')).toBe('Speaker notes for slide 2');
  });

  test('commits an edit on blur into the slide source, as one undo step', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    fireEvent.change(box(), { target: { value: 'New **notes**.' } });
    // Typing alone writes nothing.
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.blur(box());

    const deck = onChange.mock.calls.at(-1)![0] as DeckModel;
    expect(deck.slides[0]!.source).toContain('::: notes\nNew **notes**.\n:::');
    expect(deck.slides[0]!.source).not.toContain('Old notes.');
    expect(onChange).toHaveBeenCalledTimes(1);

    act(() => ctx!.undo());
    expect(box().value).toBe('Old notes.');
  });

  test('adds a notes block to a slide that has none, and removes it when emptied', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    act(() => ctx!.go(1));

    fireEvent.change(box(), { target: { value: 'Fresh.' } });
    fireEvent.blur(box());
    let deck = onChange.mock.calls.at(-1)![0] as DeckModel;
    expect(deck.slides[1]!.source).toContain('::: notes\nFresh.\n:::');

    fireEvent.change(box(), { target: { value: '   ' } });
    fireEvent.blur(box());
    deck = onChange.mock.calls.at(-1)![0] as DeckModel;
    expect(deck.slides[1]!.source).not.toContain('notes');
  });

  test('an unchanged blur writes nothing', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.focus(box());
    fireEvent.blur(box());
    expect(onChange).not.toHaveBeenCalled();
  });

  test("Ctrl+Z typed in the pane is the textarea's own, not the deck's undo", () => {
    render(<Harness />);
    // Something to undo, so a leaked shortcut would visibly act.
    act(() => ctx!.editSlide(1, '# Two, edited\n'));
    expect(ctx!.canUndo).toBe(true);

    fireEvent.keyDown(box(), { key: 'z', ctrlKey: true });
    expect(ctx!.canUndo).toBe(true);
  });

  test('renders nothing until its portal target exists', () => {
    const { container } = render(
      <Deck source={SRC}>
        <NotesPane notesEl={null} />
      </Deck>,
    );
    expect(container.querySelector('.notes-pane')).toBeNull();
  });
});
