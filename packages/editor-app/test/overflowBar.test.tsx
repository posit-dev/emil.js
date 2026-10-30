/**
 * Bar sections that move items into a "..." menu when they stop fitting.
 *
 * happy-dom has no layout and a no-op `ResizeObserver`, so both are stubbed:
 * an item is as wide as the `data-w` of the control inside it, a section as
 * wide as `room`, and a "resize" is the fake observer's callbacks being run,
 * as a browser would. Which items overflow is `computeOverflow`'s job
 * (`overflowFit.test.ts`); this checks the DOM side: the right wrappers move,
 * React keeps their content mounted, and the menu behaves as a menu.
 */
import { useState } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { BarItem, OverflowBar } from '../src/overflow/bar.js';

let room = 1000;
let observers: Array<() => void> = [];

beforeEach(() => {
  room = 1000;
  observers = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        observers.push(callback);
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      const el = this as HTMLElement;
      let width = 0;
      if (el.classList.contains('ed-ovf')) width = room;
      else if (el.classList.contains('ed-bar-item')) {
        width = Number(
          el.querySelector<HTMLElement>('[data-w]')?.dataset.w ?? 0,
        );
      }
      return {
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: width,
        bottom: 0,
        width,
        height: 0,
        toJSON: () => ({}),
      } as DOMRect;
    },
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Change the section's width and let its observers notice, as a window resize would. */
function resizeTo(width: number): void {
  room = width;
  act(() => {
    for (const notify of observers) notify();
  });
}

/** A button `w` px wide in the stub. */
function item(name: string, w: number): React.JSX.Element {
  return (
    <button type="button" data-w={w}>
      {name}
    </button>
  );
}

function names(container: Element): string[] {
  return Array.from(container.querySelectorAll('button[data-w]')).map(
    (button) => button.textContent ?? '',
  );
}

/** Wrapper text in the order the bar shows it (CSS `order`), wherever each one sits. */
function shownOrder(container: Element): string[] {
  return Array.from(container.querySelectorAll<HTMLElement>('.ed-bar-item'))
    .sort((a, b) => Number(a.style.order) - Number(b.style.order))
    .map((el) => el.textContent ?? '');
}

const row = (): HTMLElement =>
  document.querySelector<HTMLElement>('.ed-ovf-row')!;
const panel = (): HTMLElement =>
  document.querySelector<HTMLElement>('.ed-ovf-panel')!;
const more = (): HTMLButtonElement =>
  document.querySelector<HTMLButtonElement>('.ed-ovf-more')!;

/** Open or close the menu the way a mouse does: on `mousedown`, like every toolbar button. */
const toggleMenu = (button: HTMLElement = more()): void => {
  fireEvent.mouseDown(button);
};

function three(): React.JSX.Element {
  return (
    <OverflowBar moreLabel="More options">
      {item('a', 100)}
      {item('b', 100)}
      {item('c', 100)}
    </OverflowBar>
  );
}

describe('OverflowBar children', () => {
  test('everything stays in the row when it fits, and the menu button is hidden', () => {
    render(three());
    expect(names(row())).toEqual(['a', 'b', 'c']);
    expect(names(panel())).toEqual([]);
    expect(more().hidden).toBe(true);
  });

  test('the last items move into the menu first when they do not fit', () => {
    room = 250;
    render(three());
    expect(names(row())).toEqual(['a', 'b']);
    expect(names(panel())).toEqual(['c']);
    expect(more().hidden).toBe(false);
  });

  test('shrinking the section moves more items in, and growing it brings them back', () => {
    render(three());
    resizeTo(250);
    expect(names(row())).toEqual(['a', 'b']);
    resizeTo(130);
    expect(names(row())).toEqual(['a']);
    expect(names(panel()).sort()).toEqual(['b', 'c']);

    resizeTo(1000);
    expect(names(row()).sort()).toEqual(['a', 'b', 'c']);
    expect(names(panel())).toEqual([]);
    expect(more().hidden).toBe(true);
    expect(shownOrder(row())).toEqual(['a', 'b', 'c']);
  });

  test('opening the menu shows the overflowed items; Escape closes it and returns focus', () => {
    room = 250;
    render(three());
    const button = screen.getByRole('button', { name: 'More options' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(panel().hidden).toBe(true);

    toggleMenu(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(panel().hidden).toBe(false);
    expect(within(panel()).getByText('c')).not.toBeNull();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(panel().hidden).toBe(true);
    expect(document.activeElement).toBe(button);
  });

  test('a press outside closes the menu, one inside does not', () => {
    room = 250;
    render(
      <>
        {three()}
        <p>elsewhere</p>
      </>,
    );
    toggleMenu();
    fireEvent.pointerDown(within(panel()).getByText('c'));
    expect(panel().hidden).toBe(false);
    fireEvent.pointerDown(screen.getByText('elsewhere'));
    expect(panel().hidden).toBe(true);
  });

  test('the menu closes by itself once nothing overflows', () => {
    room = 250;
    render(three());
    toggleMenu();
    expect(panel().hidden).toBe(false);
    resizeTo(1000);
    expect(panel().hidden).toBe(true);
  });

  test('the menu button does not take focus from the block being edited, and opens from the keyboard too', () => {
    room = 250;
    render(three());
    // `mousedown`'s default is what moves focus: it must be prevented.
    const down = new MouseEvent('mousedown', {
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      more().dispatchEvent(down);
    });
    expect(down.defaultPrevented).toBe(true);
    expect(panel().hidden).toBe(false);

    fireEvent.keyDown(more(), { key: 'Enter' });
    expect(panel().hidden).toBe(true);
    fireEvent.keyDown(more(), { key: ' ' });
    expect(panel().hidden).toBe(false);
  });

  test('an item moved into the menu stays mounted: its state and DOM node survive', () => {
    room = 250;
    function Counter(): React.JSX.Element {
      const [n, setN] = useState(0);
      return (
        <button type="button" data-w="100" onClick={() => setN(n + 1)}>
          {`count ${n}`}
        </button>
      );
    }
    render(
      <OverflowBar>
        {item('a', 100)}
        {item('b', 100)}
        <Counter />
      </OverflowBar>,
    );
    // The counter is last, so it is in the menu.
    toggleMenu();
    const counter = within(panel()).getByText('count 0');
    fireEvent.click(counter);
    expect(within(panel()).getByText('count 1')).toBe(counter);

    // Room again: the very same node comes back to the row, with its state.
    resizeTo(1000);
    expect(within(row()).getByText('count 1')).toBe(counter);
  });

  test('a control being typed into is not moved out from under the user', () => {
    room = 250;
    render(
      <OverflowBar>
        {item('a', 100)}
        {item('b', 100)}
        <label data-w="100">
          note
          <input aria-label="Note" />
        </label>
      </OverflowBar>,
    );
    // The label overflowed (last). Focus its input inside the open menu, then
    // let the section grow: the bar would move it, but must not while focused.
    toggleMenu();
    const input = within(panel()).getByLabelText('Note');
    act(() => input.focus());
    resizeTo(1000);
    expect(panel().contains(input)).toBe(true);
    expect(document.activeElement).toBe(input);
  });

  test('a toolbar role and name pass through to the root', () => {
    render(
      <OverflowBar role="toolbar" aria-label="Text formatting">
        {item('a', 10)}
      </OverflowBar>,
    );
    expect(
      screen.getByRole('toolbar', { name: 'Text formatting' }),
    ).not.toBeNull();
  });
});

describe('OverflowBar over two rows', () => {
  function threeIn(rows: number): React.JSX.Element {
    return (
      <OverflowBar rows={rows}>
        {item('a', 100)}
        {item('b', 100)}
        {item('c', 100)}
      </OverflowBar>
    );
  }

  test('items that would overflow one row wrap onto a second instead of the menu', () => {
    room = 250;
    const { unmount } = render(threeIn(1));
    expect(names(panel())).toEqual(['c']);
    unmount();

    render(threeIn(2));
    expect(names(row())).toEqual(['a', 'b', 'c']);
    expect(names(panel())).toEqual([]);
    expect(more().hidden).toBe(true);
    expect(document.querySelector('.ed-ovf')!.getAttribute('data-rows')).toBe(
      '2',
    );
  });

  test('only what does not fit in two rows goes to the menu, last first', () => {
    // (No stylesheet loads here, so the gap between items is 0.)
    room = 120;
    render(threeIn(2));
    // The button's 28px leaves 92px per row, too narrow for a 100px item.
    expect(names(row())).toEqual([]);
    cleanup();

    room = 150;
    render(threeIn(2));
    // 122px per row holds one item each: two rows, two items.
    expect(names(row())).toEqual(['a', 'b']);
    expect(names(panel())).toEqual(['c']);
  });

  test('changing the row count re-fits', () => {
    room = 250;
    const { rerender } = render(threeIn(1));
    expect(names(panel())).toEqual(['c']);
    rerender(threeIn(2));
    expect(names(panel())).toEqual([]);
  });
});

describe('BarItem from another component', () => {
  function Harness({
    keeps,
  }: {
    keeps: Record<string, number>;
  }): React.JSX.Element {
    const [rowEl, setRowEl] = useState<HTMLDivElement | null>(null);
    return (
      <>
        <OverflowBar rowRef={setRowEl} />
        {rowEl &&
          Object.entries(keeps).map(([id, keep], i) => (
            <BarItem key={id} id={id} order={i} keep={keep} target={rowEl}>
              {item(id, 100)}
            </BarItem>
          ))}
      </>
    );
  }

  test('joins a section through its row element, and priority decides what overflows', () => {
    room = 250;
    render(<Harness keeps={{ low: 1, high: 3, mid: 2 }} />);
    // Two fit beside the button: the two highest priorities stay, `low` goes.
    expect(shownOrder(row())).toEqual(['high', 'mid']);
    expect(names(panel())).toEqual(['low']);
  });

  test('a section keeps items in their declared order whatever mounted first', () => {
    render(<Harness keeps={{ one: 1, two: 2, three: 3 }} />);
    expect(shownOrder(row())).toEqual(['one', 'two', 'three']);
  });

  test('a plain element target is just a portal (no section to join)', () => {
    function Plain(): React.JSX.Element {
      const [el, setEl] = useState<HTMLDivElement | null>(null);
      return (
        <>
          <div ref={setEl} data-testid="plain" />
          {el && (
            <BarItem id="x" order={0} keep={1} target={el}>
              {item('x', 10)}
            </BarItem>
          )}
        </>
      );
    }
    render(<Plain />);
    expect(screen.getByTestId('plain').textContent).toBe('x');
  });

  test('removing an item removes its wrapper from the bar', () => {
    const { rerender } = render(<Harness keeps={{ a: 1, b: 2 }} />);
    expect(names(row())).toEqual(['a', 'b']);
    rerender(<Harness keeps={{ a: 1 }} />);
    expect(names(row())).toEqual(['a']);
    expect(row().querySelectorAll('.ed-bar-item')).toHaveLength(1);
  });

  test('an item in the menu is removed from there too', () => {
    room = 250;
    const { rerender } = render(<Harness keeps={{ a: 3, b: 2, c: 1 }} />);
    expect(names(panel())).toEqual(['c']);
    rerender(<Harness keeps={{ a: 3, b: 2 }} />);
    expect(names(panel())).toEqual([]);
    expect(more().hidden).toBe(true);
  });
});
