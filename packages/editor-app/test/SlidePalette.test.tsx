/**
 * Issue #155 acceptance: the palette filters slides by number, title and body,
 * previews the highlighted slide, Enter keeps it and Escape restores the origin.
 */
import { Deck, useEmilDeck } from '@emiljs/react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { SlidePalette } from '../src/SlidePalette.js';

afterEach(cleanup);

const SRC = `# Intro\n\nwelcome\n\n***\n\n# Pricing\n\nfree tier\n\n***\n\n# Roadmap\n\nlater\n`;

let ctx: ReturnType<typeof useEmilDeck> | null = null;
function Capture(): null {
  ctx = useEmilDeck();
  return null;
}

function Harness({ onClose = () => {} }: { onClose?: () => void }) {
  return (
    <Deck source={SRC}>
      <Capture />
      <SlidePalette open onClose={onClose} />
    </Deck>
  );
}

const input = () => screen.getByLabelText('Go to slide', { selector: 'input' });
const type = (value: string) =>
  fireEvent.change(input(), { target: { value } });

describe('SlidePalette', () => {
  test('lists every slide with its title when the query is empty', () => {
    render(<Harness />);
    expect(screen.getAllByRole('option')).toHaveLength(3);
    expect(
      within(screen.getByRole('listbox')).getByText('Roadmap'),
    ).toBeTruthy();
  });

  test('filters by body text and previews the match', () => {
    render(<Harness />);
    type('free');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(ctx!.index).toBe(1);
  });

  test('a slide number jumps to that slide', () => {
    render(<Harness />);
    type('3');
    expect(ctx!.index).toBe(2);
  });

  test('arrow keys move the preview, Enter keeps it and closes', () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    expect(ctx!.index).toBe(1);
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(ctx!.index).toBe(1);
    expect(onClose).toHaveBeenCalled();
  });

  test('Escape returns to the slide it was opened from', () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    type('roadmap');
    expect(ctx!.index).toBe(2);
    fireEvent.keyDown(input(), { key: 'Escape' });
    expect(ctx!.index).toBe(0);
    expect(onClose).toHaveBeenCalled();
  });

  test('shows a message when nothing matches', () => {
    render(<Harness />);
    type('zzz');
    expect(screen.getByText('No matching slides')).toBeTruthy();
  });
});
