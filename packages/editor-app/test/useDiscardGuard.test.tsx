/**
 * Issue #322: the "Save changes before ...?" prompt. `confirmDiscard`
 * resolves true when it is fine to proceed with the action that would throw
 * the open deck's unsaved changes away.
 */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { useDiscardGuard } from '../src/useDiscardGuard.js';
import type { DiscardContext } from '../src/useDiscardGuard.js';

afterEach(cleanup);

function setup({
  isDirty = true,
  canSave = true,
  save = vi.fn(async () => true),
}: {
  isDirty?: boolean;
  canSave?: boolean;
  save?: () => Promise<boolean>;
} = {}) {
  let confirmDiscard!: (context: DiscardContext) => Promise<boolean>;
  function Harness(): React.JSX.Element {
    const guard = useDiscardGuard({
      isDirty,
      canSave,
      fileName: 'deck.md',
      save,
    });
    confirmDiscard = guard.confirmDiscard;
    return <>{guard.dialog}</>;
  }
  render(<Harness />);
  const ask = (context: DiscardContext = 'open'): Promise<boolean> => {
    let result!: Promise<boolean>;
    act(() => {
      result = confirmDiscard(context);
    });
    return result;
  };
  return { ask, save };
}

const dialog = () => screen.queryByRole('dialog', { name: 'Unsaved changes' });

describe('useDiscardGuard', () => {
  test('a clean deck proceeds without a dialog', async () => {
    const { ask } = setup({ isDirty: false });

    expect(await ask()).toBe(true);
    expect(dialog()).toBeNull();
  });

  test('unsaved changes ask first, naming the file and the action', async () => {
    const { ask } = setup();

    void ask('open');
    await waitFor(() => expect(dialog()).not.toBeNull());
    expect(
      screen.getByText(
        'Save changes to deck.md before opening another folder?',
      ),
    ).not.toBeNull();
    cleanup();

    const closing = setup();
    void closing.ask('close');
    await waitFor(() => expect(dialog()).not.toBeNull());
    expect(
      screen.getByText('Save changes to deck.md before closing?'),
    ).not.toBeNull();
  });

  test('Save saves, then proceeds and dismisses the dialog', async () => {
    const { ask, save } = setup();
    const result = ask();

    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));

    expect(await result).toBe(true);
    expect(save).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(dialog()).toBeNull());
  });

  test('a failed save does not proceed', async () => {
    const { ask } = setup({ save: vi.fn(async () => false) });
    const result = ask();

    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));

    expect(await result).toBe(false);
    await waitFor(() => expect(dialog()).toBeNull());
  });

  test('a save that throws does not proceed either', async () => {
    const { ask } = setup({
      save: vi.fn(async () => {
        throw new Error('boom');
      }),
    });
    const result = ask();

    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));

    expect(await result).toBe(false);
  });

  test("Don't save proceeds without saving", async () => {
    const { ask, save } = setup();
    const result = ask();

    fireEvent.click(await screen.findByRole('button', { name: 'Don’t save' }));

    expect(await result).toBe(true);
    expect(save).not.toHaveBeenCalled();
  });

  test('Cancel and Escape both stay put', async () => {
    const first = setup();
    const cancelled = first.ask();
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(await cancelled).toBe(false);
    cleanup();

    const second = setup();
    const escaped = second.ask();
    await screen.findByRole('dialog', { name: 'Unsaved changes' });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(await escaped).toBe(false);
    expect(dialog()).toBeNull();
  });

  test('with no folder to save to, it offers only Discard and Cancel', async () => {
    const { ask } = setup({ canSave: false });
    const result = ask();

    await screen.findByRole('dialog', { name: 'Unsaved changes' });
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(
      screen.getByText('Discard your changes before opening another folder?'),
    ).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(await result).toBe(true);
  });

  test('a second request while the dialog is open shares the same prompt', async () => {
    const { ask } = setup();
    const first = ask('close');
    const second = ask('close');

    await screen.findByRole('dialog', { name: 'Unsaved changes' });
    expect(screen.getAllByRole('dialog')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await first).toBe(false);
    expect(await second).toBe(false);
  });

  test('the controls are disabled while the save is in flight', async () => {
    let finish!: (ok: boolean) => void;
    const { ask } = setup({
      save: () => new Promise<boolean>((resolve) => (finish = resolve)),
    });
    const result = ask();

    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));

    const saving = await screen.findByRole('button', { name: 'Saving...' });
    expect((saving as HTMLButtonElement).disabled).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Cancel' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    await act(async () => finish(true));
    expect(await result).toBe(true);
  });
});
