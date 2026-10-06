/**
 * Issue #331: dragging the background commits framing to the source, and the
 * slide keeps showing it after the overlay closes.
 */
import { Deck } from '@emiljs/react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { BackgroundOverlay } from '../src/index.js';

afterEach(cleanup);

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    width: 1000,
    height: 500,
    right: 1000,
    bottom: 500,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
});

const SRC = `---\n---\n\n---\nbackground: url(a.png)\nbackground-position: 10% 10%\nbackground-size: 50% 50%\n---\n\n# One\n`;

function Harness({
  onChange,
}: {
  onChange: (d: unknown) => void;
}): React.JSX.Element {
  const [open, setOpen] = useState(true);
  return (
    <Deck source={SRC} onChange={onChange}>
      {open && <BackgroundOverlay index={0} onDone={() => setOpen(false)} />}
    </Deck>
  );
}

describe('BackgroundOverlay', () => {
  test('a committed drag survives closing the overlay', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const section = document.querySelector('section.slide') as HTMLElement;
    expect(section.getAttribute('style')).toContain('--slide-bg-x: 10');

    const move = screen.getByLabelText('Move background');
    fireEvent.pointerDown(move, { pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(move, { pointerId: 1, clientX: 100, clientY: 0 });
    fireEvent.pointerUp(move, { pointerId: 1, clientX: 100, clientY: 0 });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]![0].slides[0].config.backgroundPosition).toBe(
      '20% 10%',
    );
    expect(section.getAttribute('style')).toContain('--slide-bg-x: 20');

    act(() => {
      fireEvent.click(screen.getByText('Done'));
    });
    expect(screen.queryByLabelText('Move background')).toBeNull();
    expect(section.getAttribute('style')).toContain('--slide-bg-x: 20');
    expect(section.getAttribute('style')).toContain('--slide-bg-size: 50% 50%');
  });
});
