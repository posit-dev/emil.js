import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ShortcutsDialog, isShortcutsKey } from '../src/ShortcutsDialog.js';

function key(init: KeyboardEventInit, target?: Element): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { bubbles: true, ...init });
  if (target) Object.defineProperty(e, 'target', { value: target });
  return e;
}

describe('isShortcutsKey', () => {
  it('accepts ? and Mod+/', () => {
    expect(isShortcutsKey(key({ key: '?' }))).toBe(true);
    expect(isShortcutsKey(key({ key: '/', ctrlKey: true }))).toBe(true);
    expect(isShortcutsKey(key({ key: '/', metaKey: true }))).toBe(true);
  });

  it('ignores other keys and a bare /', () => {
    expect(isShortcutsKey(key({ key: 'a' }))).toBe(false);
    expect(isShortcutsKey(key({ key: '/' }))).toBe(false);
  });

  it('ignores typing in a text field', () => {
    const input = document.createElement('input');
    document.body.append(input);
    expect(isShortcutsKey(key({ key: '?' }, input))).toBe(false);
    input.remove();
  });
});

describe('ShortcutsDialog', () => {
  it('lists shortcuts and closes on Escape and the Close button', () => {
    const onClose = vi.fn();
    render(<ShortcutsDialog onClose={onClose} />);
    expect(
      screen.getByRole('dialog', { name: 'Keyboard shortcuts' }),
    ).toBeTruthy();
    expect(screen.getByText('Duplicate')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: '?' });
    expect(onClose).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(window, { key: '/', ctrlKey: true });
    expect(onClose).toHaveBeenCalledTimes(3);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(4);
  });
});
