/**
 * Issue #165 acceptance (editor-app UI): the docked source pane shows the
 * deck's Markdown read-only, picks up canvas edits and undo, and follows the
 * current slide both ways.
 */
import { useState } from 'react';
import { serialize } from '@emiljs/core';
import { Deck, useEmilDeck } from '@emiljs/react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { SourcePane, slideAtOffset } from '../src/SourcePane.js';

afterEach(cleanup);

const SRC = `# One\n\n***\n\n# Two\n\n***\n\n# Three\n`;

let ctx: ReturnType<typeof useEmilDeck> | null = null;
function Capture(): null {
  ctx = useEmilDeck();
  return null;
}

function Harness(): React.JSX.Element {
  const [sourceEl, setSourceEl] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <div ref={setSourceEl} />
      <Deck source={SRC}>
        <Capture />
        <SourcePane sourceEl={sourceEl} />
      </Deck>
    </>
  );
}

const box = () => screen.getByRole('textbox') as HTMLTextAreaElement;

describe('slideAtOffset', () => {
  test('picks the last slide starting at or before the caret', () => {
    expect(slideAtOffset([0, 10, 20], 0)).toBe(0);
    expect(slideAtOffset([0, 10, 20], 9)).toBe(0);
    expect(slideAtOffset([0, 10, 20], 10)).toBe(1);
    expect(slideAtOffset([0, 10, 20], 99)).toBe(2);
  });
});

describe('SourcePane', () => {
  test("shows the deck's Markdown, read-only and wrapped", () => {
    render(<Harness />);
    expect(box().value).toBe(serialize(ctx!.deck));
    expect(box().readOnly).toBe(true);
    expect(box().getAttribute('wrap')).toBe('soft');
  });

  test('shows a canvas edit and its undo', () => {
    render(<Harness />);
    const original = box().value;
    act(() => ctx!.editSlide(1, '# Changed\n'));
    expect(box().value).toContain('# Changed');
    act(() => ctx!.undo());
    expect(box().value).toBe(original);
  });

  test('moving the caret into another slide goes to that slide', () => {
    render(<Harness />);
    const at = box().value.indexOf('# Three');
    box().setSelectionRange(at, at);
    fireEvent.keyUp(box());
    expect(ctx!.index).toBe(2);
  });

  test('going to another slide does not move the caret', () => {
    render(<Harness />);
    box().setSelectionRange(0, 0);
    act(() => ctx!.go(2));
    expect(box().selectionStart).toBe(0);
    expect(ctx!.index).toBe(2);
  });
});
