/**
 * Issue #322: leaving the app with unsaved changes. The window half runs
 * through Tauri's `onCloseRequested` (red button, Cmd/Ctrl+W and, because the
 * Rust shell routes Quit through a window close, Cmd/Ctrl+Q); a browser tab
 * gets `beforeunload`.
 */
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const { isTauriMock, appWindow } = vi.hoisted(() => ({
  isTauriMock: vi.fn(() => true),
  appWindow: {
    handler: null as null | ((event: { preventDefault: () => void }) => void),
    unlisten: vi.fn(),
    onCloseRequested: vi.fn(),
    destroy: vi.fn(async () => {}),
  },
}));

vi.mock('../src/storage/tauriAdapter.js', () => ({
  isTauriRuntime: isTauriMock,
}));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => appWindow,
}));

const { isCloseGuardEnabled, useCloseGuard } =
  await import('../src/closeGuard.js');

beforeEach(() => {
  isTauriMock.mockReturnValue(true);
  appWindow.handler = null;
  appWindow.unlisten.mockClear();
  appWindow.destroy.mockClear();
  appWindow.onCloseRequested.mockReset();
  appWindow.onCloseRequested.mockImplementation(async (handler) => {
    appWindow.handler = handler;
    return appWindow.unlisten;
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('isCloseGuardEnabled', () => {
  test('is off in dev builds, so debugging never prompts', () => {
    expect(isCloseGuardEnabled({ DEV: true })).toBe(false);
  });

  test('EMILJS_EDITOR_CLOSE_GUARD=1 turns it back on in dev', () => {
    expect(
      isCloseGuardEnabled({ DEV: true, EMILJS_EDITOR_CLOSE_GUARD: '1' }),
    ).toBe(true);
    expect(
      isCloseGuardEnabled({ DEV: true, EMILJS_EDITOR_CLOSE_GUARD: '0' }),
    ).toBe(false);
  });

  test('release builds always guard', () => {
    expect(isCloseGuardEnabled({ DEV: false })).toBe(true);
  });
});

describe('useCloseGuard (desktop window)', () => {
  const setup = (
    isDirty: boolean,
    confirmDiscard = vi.fn(async () => true),
    enabled = true,
  ) => {
    const hook = renderHook(
      (props: { isDirty: boolean }) =>
        useCloseGuard({ enabled, isDirty: props.isDirty, confirmDiscard }),
      { initialProps: { isDirty } },
    );
    return { ...hook, confirmDiscard };
  };
  const requestClose = async (): Promise<{ preventDefault: () => void }> => {
    await waitFor(() => expect(appWindow.handler).not.toBeNull());
    const event = { preventDefault: vi.fn() };
    await appWindow.handler?.(event);
    return event;
  };

  test('a clean deck closes without asking', async () => {
    const { confirmDiscard } = setup(false);

    const event = await requestClose();

    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(confirmDiscard).not.toHaveBeenCalled();
    expect(appWindow.destroy).not.toHaveBeenCalled();
  });

  test('unsaved changes hold the close and ask first; proceeding destroys the window', async () => {
    const { confirmDiscard } = setup(
      true,
      vi.fn(async () => true),
    );

    const event = await requestClose();

    expect(event.preventDefault).toHaveBeenCalled();
    expect(confirmDiscard).toHaveBeenCalledWith('close');
    expect(appWindow.destroy).toHaveBeenCalled();
  });

  test('cancelling the prompt keeps the window open', async () => {
    setup(
      true,
      vi.fn(async () => false),
    );

    const event = await requestClose();

    expect(event.preventDefault).toHaveBeenCalled();
    expect(appWindow.destroy).not.toHaveBeenCalled();
  });

  test('reads the latest dirty state without re-registering', async () => {
    const { rerender } = setup(false);
    await waitFor(() => expect(appWindow.handler).not.toBeNull());

    rerender({ isDirty: true });
    const event = { preventDefault: vi.fn() };
    await appWindow.handler?.(event);

    expect(event.preventDefault).toHaveBeenCalled();
    expect(appWindow.onCloseRequested).toHaveBeenCalledTimes(1);
  });

  test('does nothing when disabled (dev builds)', async () => {
    setup(
      true,
      vi.fn(async () => true),
      false,
    );
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(appWindow.onCloseRequested).not.toHaveBeenCalled();
  });

  test('stops listening on unmount', async () => {
    const { unmount } = setup(true);
    await waitFor(() => expect(appWindow.handler).not.toBeNull());

    unmount();

    expect(appWindow.unlisten).toHaveBeenCalled();
  });

  test('a window API failure leaves closing unguarded instead of crashing', async () => {
    appWindow.onCloseRequested.mockRejectedValue(new Error('not allowed'));

    expect(() => setup(true)).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});

describe('useCloseGuard (browser tab)', () => {
  beforeEach(() => isTauriMock.mockReturnValue(false));

  const unload = (): Event => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event;
  };

  test('unsaved changes trigger the browser prompt', () => {
    renderHook(() =>
      useCloseGuard({
        enabled: true,
        isDirty: true,
        confirmDiscard: async () => true,
      }),
    );

    expect(unload().defaultPrevented).toBe(true);
    expect(appWindow.onCloseRequested).not.toHaveBeenCalled();
  });

  test('a clean deck leaves silently', () => {
    renderHook(() =>
      useCloseGuard({
        enabled: true,
        isDirty: false,
        confirmDiscard: async () => true,
      }),
    );

    expect(unload().defaultPrevented).toBe(false);
  });

  test('removes its listener on unmount and when disabled', () => {
    const { unmount } = renderHook(() =>
      useCloseGuard({
        enabled: true,
        isDirty: true,
        confirmDiscard: async () => true,
      }),
    );
    unmount();
    expect(unload().defaultPrevented).toBe(false);

    renderHook(() =>
      useCloseGuard({
        enabled: false,
        isDirty: true,
        confirmDiscard: async () => true,
      }),
    );
    expect(unload().defaultPrevented).toBe(false);
  });
});
