import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ShortcutsDialog } from '../src/ShortcutsDialog.js';
import { COMMANDS, type Command } from '../src/shortcuts/registry.js';
import { GESTURES } from '../src/shortcuts/gestures.js';

describe('ShortcutsDialog', () => {
  afterEach(cleanup);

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

  it('is rendered from the registry: one row per command that works in a browser tab', () => {
    render(<ShortcutsDialog onClose={() => {}} />);
    const bindable = (COMMANDS as readonly Command[]).filter(
      (c) => c.keys.length > 0 && (!c.native || c.web || c.external),
    );
    expect(
      document.querySelectorAll('dl:not([data-gestures]) dt'),
    ).toHaveLength(bindable.length);
    // Menu-only commands (Save, Zoom in, ...) do not work outside the desktop app.
    expect(screen.queryByText('Zoom in')).toBeNull();
    expect(screen.getByText('Find')).toBeTruthy();
  });

  it('lists the mouse and trackpad gestures from the gesture table', () => {
    render(<ShortcutsDialog onClose={() => {}} />);
    const section = screen.getByRole('region', { name: 'Mouse and trackpad' });
    expect(section.querySelectorAll('dt')).toHaveLength(GESTURES.length);
    expect(
      screen.getByText(
        'Add it to the selection, or remove it if it is already in it',
      ),
    ).toBeTruthy();
  });
});
