/** The shared color picker (issue #472): wheel/hex/presets/recents. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ColorPicker } from '../src/index.js';
import { hexToHsv, hsvToHex, normalizeHex } from '../src/colorMath.js';
import { resetRecentColors } from '../src/recentColors.js';

afterEach(() => {
  cleanup();
  resetRecentColors();
});

describe('colorMath', () => {
  test('normalizeHex accepts short and long forms', () => {
    expect(normalizeHex('#ABC')).toBe('#aabbcc');
    expect(normalizeHex('112233')).toBe('#112233');
    expect(normalizeHex('red')).toBeNull();
  });

  test('hex <-> hsv round-trips', () => {
    for (const hex of ['#ff0000', '#3a7bd5', '#000000', '#ffffff']) {
      expect(hsvToHex(hexToHsv(hex)!)).toBe(hex);
    }
  });
});

describe('ColorPicker', () => {
  function setup(value?: string) {
    const onChange = vi.fn();
    render(<ColorPicker label="Fill" value={value} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Fill' }));
    return onChange;
  }

  test('opens a dialog with a hex field, wheel and Flexoki presets', () => {
    setup('#112233');
    expect(screen.getByRole('dialog')).not.toBeNull();
    expect((screen.getByLabelText('Fill hex') as HTMLInputElement).value).toBe(
      '#112233',
    );
    expect(screen.getByLabelText('Fill hue and saturation')).not.toBeNull();
    expect(
      screen.getByRole('button', { name: 'Flexoki red 400 #d14d41' }),
    ).not.toBeNull();
  });

  test('a valid hex is committed, an invalid one is not', () => {
    const onChange = setup();
    fireEvent.change(screen.getByLabelText('Fill hex'), {
      target: { value: 'zzz' },
    });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Fill hex'), {
      target: { value: '#F0a' },
    });
    expect(onChange).toHaveBeenCalledWith('#ff00aa');
  });

  test('a preset commits its color and closing records it as recent', () => {
    const onChange = setup();
    fireEvent.click(
      screen.getByRole('button', { name: 'Flexoki blue 400 #4385be' }),
    );
    expect(onChange).toHaveBeenCalledWith('#4385be');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Fill' }));
    expect(
      screen.getByRole('button', { name: 'Recent #4385be' }),
    ).not.toBeNull();
  });

  test('keepEditing stops the trigger press from taking focus', () => {
    render(
      <ColorPicker
        label="Fill"
        value="#112233"
        onChange={vi.fn()}
        keepEditing
      />,
    );
    const trigger = screen.getByRole('button', { name: 'Fill' });
    expect(fireEvent.mouseDown(trigger)).toBe(false);
  });
});
