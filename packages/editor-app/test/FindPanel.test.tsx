/**
 * Issue #143 acceptance (editor-app UI): the find panel searches every slide's
 * block text, jumps to a match's slide and block, and replaces through the
 * deck's own edit seam, with "Replace all" as a single undo step.
 */
import { Deck, useEmilDeck } from '@emiljs/react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { FindPanel } from '../src/FindPanel.js';

afterEach(cleanup);

const SRC = `# Cat one\n\nA cat {left=1}\n\n***\n\n# Two\n\nconcatenate the cat\n`;

let ctx: ReturnType<typeof useEmilDeck> | null = null;
function Capture(): null {
  ctx = useEmilDeck();
  return null;
}

function Harness({
  replace = false,
  onSelectChange = () => {},
}: {
  replace?: boolean;
  onSelectChange?: (anchor: string | null) => void;
}): React.JSX.Element {
  return (
    <Deck source={SRC}>
      <Capture />
      <FindPanel
        request={{ replace, nonce: 1 }}
        onClose={() => {}}
        onSelectChange={onSelectChange}
      />
    </Deck>
  );
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('FindPanel', () => {
  test('lists matches across slides and skips attribute blocks', () => {
    render(<Harness />);
    type('Find', 'left');
    expect(screen.getByText('No results')).toBeTruthy();
    type('Find', 'cat');
    expect(screen.getByText('1 of 4')).toBeTruthy();
  });

  test('whole word excludes matches inside other words', () => {
    render(<Harness />);
    type('Find', 'cat');
    fireEvent.click(screen.getByTitle('Whole word'));
    expect(screen.getByText('1 of 3')).toBeTruthy();
  });

  test('stepping to a match navigates to its slide and selects its block', () => {
    const onSelectChange = vi.fn();
    render(<Harness onSelectChange={onSelectChange} />);
    type('Find', 'concatenate');
    fireEvent.click(screen.getByLabelText('Next match'));
    expect(ctx!.index).toBe(1);
    expect(onSelectChange).toHaveBeenCalledWith('b1');
  });

  test('replace all rewrites every slide as one undo step', () => {
    render(<Harness replace />);
    type('Find', 'cat');
    fireEvent.click(screen.getByTitle('Whole word'));
    type('Replace with', 'dog');
    fireEvent.click(screen.getByText('Replace all'));
    const sources = () => ctx!.deck.slides.map((s) => s.source);
    expect(sources()).toEqual([
      '# dog one\n\nA dog {left=1}',
      '# Two\n\nconcatenate the dog',
    ]);
    act(() => ctx!.undo());
    expect(sources().join('')).toContain('Cat one');
    expect(sources().join('')).toContain('A cat');
    expect(sources().join('')).toContain('the cat');
    expect(ctx!.canUndo).toBe(false);
  });

  test('replace swaps one match at a time', () => {
    render(<Harness replace />);
    type('Find', 'cat');
    type('Replace with', 'dog');
    fireEvent.click(screen.getAllByText('Replace')[1]!);
    expect(ctx!.deck.slides[0]!.source).toContain('# dog one');
    expect(ctx!.deck.slides[0]!.source).toContain('A cat');
  });
});
