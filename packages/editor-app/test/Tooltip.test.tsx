import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { Tooltip } from '../src/shortcuts/Tooltip.js';
import { MenuShortcut, menuItemProps } from '../src/shortcuts/MenuShortcut.js';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Tooltip', () => {
  it('exposes the binding as aria-keyshortcuts', () => {
    render(
      <Tooltip label="Undo" command="undo">
        <button type="button">Undo</button>
      </Tooltip>,
    );
    const keys = screen.getByRole('button').getAttribute('aria-keyshortcuts');
    expect(keys).toMatch(/^(Control|Meta)\+Z$/);
  });

  it('shows label and binding on keyboard focus, and hides on blur', () => {
    render(
      <Tooltip label="Undo" command="undo">
        <button type="button">Undo</button>
      </Tooltip>,
    );
    const button = screen.getByRole('button');
    expect(screen.queryByRole('tooltip')).toBeNull();
    act(() => button.focus());
    expect(screen.getByRole('tooltip').textContent).toMatch(
      /^Undo \((⌘Z|Ctrl\+Z)\)$/,
    );
    act(() => button.blur());
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('shows on hover after a delay, and hides on mouse leave', () => {
    vi.useFakeTimers();
    render(
      <Tooltip label="Redo" command="redo">
        <button type="button">Redo</button>
      </Tooltip>,
    );
    const button = screen.getByRole('button');
    fireEvent.mouseEnter(button);
    expect(screen.queryByRole('tooltip')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(screen.getByRole('tooltip').textContent).toMatch(/^Redo \(/);
    fireEvent.mouseLeave(button);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('does not show if the mouse leaves before the delay', () => {
    vi.useFakeTimers();
    render(
      <Tooltip label="Redo" command="redo">
        <button type="button">Redo</button>
      </Tooltip>,
    );
    const button = screen.getByRole('button');
    fireEvent.mouseEnter(button);
    fireEvent.mouseLeave(button);
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('dismisses on Escape', () => {
    render(
      <Tooltip label="Undo" command="undo">
        <button type="button">Undo</button>
      </Tooltip>,
    );
    act(() => screen.getByRole('button').focus());
    expect(screen.getByRole('tooltip')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it("keeps the control's own handlers", () => {
    const onFocus = vi.fn();
    render(
      <Tooltip label="Undo" command="undo">
        <button type="button" onFocus={onFocus}>
          Undo
        </button>
      </Tooltip>,
    );
    fireEvent.focus(screen.getByRole('button'));
    expect(onFocus).toHaveBeenCalledTimes(1);
  });

  it('leaves a control alone when its command has no binding in this runtime', () => {
    // Save lives in the native menu; a browser tab has no such shortcut.
    render(
      <Tooltip label="Save" command="save">
        <button type="button">Save</button>
      </Tooltip>,
    );
    const button = screen.getByRole('button');
    expect(button.hasAttribute('aria-keyshortcuts')).toBe(false);
    fireEvent.focus(button);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('shows just the label for an icon-only control whose command has no binding here', () => {
    render(
      <Tooltip label="Reset position" command="resetPosition" showLabel>
        <button type="button" aria-label="Reset position" />
      </Tooltip>,
    );
    const button = screen.getByRole('button', { name: 'Reset position' });
    // No binding to announce, but the name is still shown.
    expect(button.hasAttribute('aria-keyshortcuts')).toBe(false);
    act(() => button.focus());
    expect(screen.getByRole('tooltip').textContent).toBe('Reset position');
  });

  it('still shows the binding when there is one, with showLabel set', () => {
    render(
      <Tooltip label="Undo" command="undo" showLabel>
        <button type="button" aria-label="Undo" />
      </Tooltip>,
    );
    act(() => screen.getByRole('button').focus());
    expect(screen.getByRole('tooltip').textContent).toMatch(
      /^Undo \((⌘Z|Ctrl\+Z)\)$/,
    );
  });
});

describe('menu item shortcuts', () => {
  it('renders the binding aria-hidden, so the item keeps its plain name', () => {
    const props = menuItemProps('duplicateBlock');
    render(
      <button type="button" role="menuitem" {...props}>
        Duplicate
        <MenuShortcut command="duplicateBlock" />
      </button>,
    );
    const item = screen.getByRole('menuitem', { name: 'Duplicate' });
    expect(item.getAttribute('aria-keyshortcuts')).toMatch(/\+D$/);
    expect(item.querySelector('[aria-hidden="true"]')?.textContent).toMatch(
      /^(⌘D|Ctrl\+D)$/,
    );
  });

  it('adds nothing for an item without a binding', () => {
    expect(menuItemProps(undefined)).toEqual({});
    expect(menuItemProps('save')).toEqual({});
    const { container } = render(<MenuShortcut command="save" />);
    expect(container.innerHTML).toBe('');
  });
});
