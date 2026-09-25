/**
 * Issue #132 acceptance: the element list renders one row per top-level
 * block on the current slide, labeled by its DOM tag with a text preview,
 * clicking a row reports the block's anchor via `onSelectChange`, the
 * `selected` prop drives which row is marked active, switching slides
 * refreshes the row list, and a slide with no blocks shows an empty-state
 * message instead of an empty list.
 */
import { useState } from 'react';
import { Deck, useEmilDeck } from '@emiljs/react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ElementList } from '../src/ElementList.js';

afterEach(cleanup);

const SRC = `# One\n\ntext one\n\n***\n\n## Two\n\n- item\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n`;
const EMPTY_SLIDE_SRC = `\n`;

function NextSlideButton(): React.JSX.Element {
  const { next } = useEmilDeck();
  return (
    <button type="button" onClick={next}>
      Next slide
    </button>
  );
}

function Harness({
  source,
  selected,
  onSelectChange,
}: {
  source: string;
  selected: string | null;
  onSelectChange: (anchor: string | null) => void;
}): React.JSX.Element {
  const [sidebarEl, setSidebarEl] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <div ref={setSidebarEl} />
      <Deck source={source}>
        <ElementList
          sidebarEl={sidebarEl}
          selected={selected}
          onSelectChange={onSelectChange}
        />
        <NextSlideButton />
      </Deck>
    </>
  );
}

function ControlledHarness({ source }: { source: string }): React.JSX.Element {
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <Harness source={source} selected={selected} onSelectChange={setSelected} />
  );
}

/** The rendered slide content can itself contain `<li>`s (implicit `listitem` role) — scope role queries to the element list's own `<div role="list">` so they don't pick those up. */
function elementList(): HTMLElement {
  return screen.getByRole('list', { name: 'Elements' });
}

describe('ElementList', () => {
  test('renders one labeled row per block on the current slide', () => {
    render(<Harness source={SRC} selected={null} onSelectChange={vi.fn()} />);

    const rows = within(elementList()).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(screen.getByLabelText('Heading block')).not.toBeNull();
    expect(screen.getByLabelText('Paragraph block').textContent).toContain(
      'text one',
    );
  });

  test('clicking a row reports the block anchor via onSelectChange', () => {
    const onSelectChange = vi.fn();
    render(
      <Harness source={SRC} selected={null} onSelectChange={onSelectChange} />,
    );

    fireEvent.click(screen.getByLabelText('Paragraph block'));

    expect(onSelectChange).toHaveBeenCalledWith('b1');
  });

  test('the selected prop marks the matching row active', () => {
    render(<Harness source={SRC} selected="b1" onSelectChange={vi.fn()} />);

    expect(
      screen.getByLabelText('Paragraph block').getAttribute('aria-current'),
    ).toBe('true');
    expect(
      screen.getByLabelText('Heading block').getAttribute('aria-current'),
    ).toBeNull();
  });

  test('selecting a row on the list stays in sync as the shared selection state changes', () => {
    render(<ControlledHarness source={SRC} />);

    fireEvent.click(screen.getByLabelText('Heading block'));

    expect(
      screen.getByLabelText('Heading block').getAttribute('aria-current'),
    ).toBe('true');
  });

  test('switching slides refreshes the row list', () => {
    render(<Harness source={SRC} selected={null} onSelectChange={vi.fn()} />);

    fireEvent.click(screen.getByText('Next slide'));

    expect(within(elementList()).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByLabelText('List block')).not.toBeNull();
    expect(screen.getByLabelText('Table block')).not.toBeNull();
  });

  test('a slide with no blocks shows an empty-state message', () => {
    render(
      <Harness
        source={EMPTY_SLIDE_SRC}
        selected={null}
        onSelectChange={vi.fn()}
      />,
    );

    expect(within(elementList()).queryAllByRole('listitem')).toHaveLength(0);
    expect(screen.getByText('No elements on this slide.')).not.toBeNull();
  });
});
