/**
 * `setAppFullscreen` (issue #134): under the Tauri shell it asks the native
 * window for real OS fullscreen; in a plain browser tab it falls back to the
 * standard Fullscreen API. Both `@tauri-apps/api/window` and `isTauriRuntime`
 * are mocked here since neither a real Tauri IPC bridge nor a real browser
 * fullscreen permission prompt is available under jsdom.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';

const { isTauriRuntimeMock, setFullscreenMock, getCurrentWindowMock } =
  vi.hoisted(() => ({
    isTauriRuntimeMock: vi.fn(),
    setFullscreenMock: vi.fn(),
    getCurrentWindowMock: vi.fn(),
  }));

vi.mock('../src/storage/tauriAdapter.js', () => ({
  isTauriRuntime: isTauriRuntimeMock,
}));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: getCurrentWindowMock,
}));

getCurrentWindowMock.mockReturnValue({ setFullscreen: setFullscreenMock });

const { setAppFullscreen } = await import('../src/presentMode.js');

afterEach(() => {
  vi.clearAllMocks();
  getCurrentWindowMock.mockReturnValue({ setFullscreen: setFullscreenMock });
});

describe('setAppFullscreen', () => {
  test('under Tauri, asks the native window for fullscreen instead of the browser API', async () => {
    isTauriRuntimeMock.mockReturnValue(true);
    const requestFullscreen = vi.fn();
    document.documentElement.requestFullscreen = requestFullscreen;

    await setAppFullscreen(true);

    expect(setFullscreenMock).toHaveBeenCalledWith(true);
    expect(requestFullscreen).not.toHaveBeenCalled();
  });

  test('outside Tauri, falls back to the Fullscreen API', async () => {
    isTauriRuntimeMock.mockReturnValue(false);
    const requestFullscreen = vi.fn();
    document.documentElement.requestFullscreen = requestFullscreen;

    await setAppFullscreen(true);

    expect(requestFullscreen).toHaveBeenCalled();
    expect(setFullscreenMock).not.toHaveBeenCalled();
  });

  test('outside Tauri, exiting only calls exitFullscreen when actually fullscreen', async () => {
    isTauriRuntimeMock.mockReturnValue(false);
    const exitFullscreen = vi.fn();
    document.exitFullscreen = exitFullscreen;
    Object.defineProperty(document, 'fullscreenElement', {
      value: null,
      configurable: true,
    });

    await setAppFullscreen(false);

    expect(exitFullscreen).not.toHaveBeenCalled();
  });

  test('a rejected fullscreen request is swallowed, not thrown', async () => {
    isTauriRuntimeMock.mockReturnValue(true);
    setFullscreenMock.mockRejectedValueOnce(
      new Error('no fullscreen capability'),
    );

    await expect(setAppFullscreen(true)).resolves.toBeUndefined();
  });
});
