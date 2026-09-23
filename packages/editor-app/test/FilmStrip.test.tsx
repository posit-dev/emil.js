/**
 * Issue #121 acceptance: the sidebar renders one thumbnail per slide, the
 * current slide's thumbnail is marked active, and clicking another thumbnail
 * jumps the deck to it.
 */
import { useState } from 'react';
import { Deck, useEmilDeck } from '@emiljs/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { FilmStrip } from '../src/FilmStrip.js';

afterEach(cleanup);

const SRC = `# One\n\ntext one\n\n***\n\n# Two\n\ntext two\n`;

function CurrentIndex(): React.JSX.Element {
  const { index } = useEmilDeck();
  return <span data-testid="current-index">{index}</span>;
}

function Harness({ source }: { source: string }): React.JSX.Element {
  const [sidebarEl, setSidebarEl] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <div ref={setSidebarEl} />
      <Deck source={source}>
        <FilmStrip sidebarEl={sidebarEl} />
        <CurrentIndex />
      </Deck>
    </>
  );
}

describe('FilmStrip', () => {
  test('renders a thumbnail per slide, marking the current one active', () => {
    render(<Harness source={SRC} />);

    const thumbs = screen.getAllByRole('listitem');
    expect(thumbs).toHaveLength(2);
    expect(screen.getByLabelText('Slide 1').getAttribute('aria-current')).toBe(
      'true',
    );
    expect(
      screen.getByLabelText('Slide 2').getAttribute('aria-current'),
    ).toBeNull();
  });

  test('clicking a thumbnail jumps the deck to that slide', () => {
    render(<Harness source={SRC} />);

    fireEvent.click(screen.getByLabelText('Slide 2'));

    expect(screen.getByTestId('current-index').textContent).toBe('1');
    expect(screen.getByLabelText('Slide 2').getAttribute('aria-current')).toBe(
      'true',
    );
  });
});
