/**
 * The toolbar's "Grid & guides" dropdown (issues #147, #170, #137).
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { CanvasViewMenu } from '../src/CanvasViewMenu.js';
import {
  DEFAULT_VIEW_SETTINGS,
  type ViewSettings,
} from '../src/storage/viewSettings.js';

afterEach(cleanup);

function renderMenu(
  view: Partial<ViewSettings> = {},
  guideCount = 0,
): {
  onChange: ReturnType<typeof vi.fn>;
  onClearGuides: ReturnType<typeof vi.fn>;
  details: HTMLDetailsElement;
} {
  const onChange = vi.fn();
  const onClearGuides = vi.fn();
  const { container } = render(
    <CanvasViewMenu
      view={{ ...DEFAULT_VIEW_SETTINGS, ...view }}
      onChange={onChange}
      guideCount={guideCount}
      onClearGuides={onClearGuides}
    />,
  );
  return {
    onChange,
    onClearGuides,
    details: container.querySelector('details')!,
  };
}

describe('CanvasViewMenu', () => {
  test('is a single collapsed summary until opened', () => {
    const { details } = renderMenu();
    expect(details.open).toBe(false);
    expect(screen.getByText('Grid & guides')).not.toBeNull();
  });

  test('each checkbox reflects the settings and reports its own change', () => {
    const { onChange } = renderMenu({ rulers: true, smartGuides: false });
    const box = (name: string): HTMLInputElement =>
      screen.getByLabelText(name) as HTMLInputElement;
    expect(box('Rulers').checked).toBe(true);
    expect(box('Grid').checked).toBe(false);
    expect(box('Snap to grid').checked).toBe(false);
    expect(box('Guides').checked).toBe(true);
    expect(box('Smart guides').checked).toBe(false);

    fireEvent.click(box('Grid'));
    expect(onChange).toHaveBeenLastCalledWith({ grid: true });
    fireEvent.click(box('Smart guides'));
    expect(onChange).toHaveBeenLastCalledWith({ smartGuides: true });
    fireEvent.click(box('Rulers'));
    expect(onChange).toHaveBeenLastCalledWith({ rulers: false });
  });

  test('the grid step shows only while the grid or snapping is on', () => {
    const { onChange } = renderMenu();
    expect(screen.queryByLabelText('Grid step')).toBeNull();
    cleanup();

    renderMenu({ snapToGrid: true, gridStep: 40 });
    const step = screen.getByLabelText('Grid step') as HTMLSelectElement;
    expect(step.value).toBe('40');
    expect(onChange).not.toHaveBeenCalled();
  });

  test('changing the grid step reports a number', () => {
    const { onChange } = renderMenu({ grid: true });
    fireEvent.change(screen.getByLabelText('Grid step'), {
      target: { value: '160' },
    });
    expect(onChange).toHaveBeenCalledWith({ gridStep: 160 });
  });

  test('Clear guides is off with no guides and calls back when there are some', () => {
    const none = renderMenu({}, 0);
    expect(
      (
        screen.getByRole('button', {
          name: 'Clear guides',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(none.onClearGuides).not.toHaveBeenCalled();
    cleanup();

    const some = renderMenu({}, 2);
    fireEvent.click(screen.getByRole('button', { name: 'Clear guides' }));
    expect(some.onClearGuides).toHaveBeenCalledTimes(1);
  });

  test('closes on Escape', () => {
    const { details } = renderMenu();
    details.open = true;
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(details.open).toBe(false);
  });

  test('closes on a press outside, but not on one inside', () => {
    const { details } = renderMenu();
    details.open = true;
    fireEvent.pointerDown(screen.getByLabelText('Rulers'));
    expect(details.open).toBe(true);
    fireEvent.pointerDown(document.body);
    expect(details.open).toBe(false);
  });

  test('other keys leave it open', () => {
    const { details } = renderMenu();
    details.open = true;
    fireEvent.keyDown(window, { key: 'a' });
    expect(details.open).toBe(true);
  });
});
