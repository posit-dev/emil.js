/**
 * Issue #130 acceptance (editor-app UI): Undo/Redo buttons are disabled
 * exactly when `useEmilDeck()`'s `canUndo`/`canRedo` are false, and clicking
 * them drives the same `undo`/`redo` the keyboard shortcuts use.
 */
import { useState } from 'react';
import type { Deck as DeckModel } from '@emiljs/core';
import type { Event, UnlistenFn } from '@tauri-apps/api/event';
import { listen } from '@tauri-apps/api/event';
import { Deck, useEmilDeck } from '@emiljs/react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { UndoRedoControls } from '../src/UndoRedoControls.js';

// Real `listen` reaches for Tauri's IPC bridge, which doesn't exist under
// jsdom/happy-dom; stub it so the Tauri-runtime tests below can capture the
// registered handlers and invoke them directly, as the native menu would via
// an app event.
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn() }));

afterEach(cleanup);

const SRC = `# Heading\n\nfirst paragraph\n`;

/** A descendant that captures the deck context so a test can drive edits. */
let ctx: ReturnType<typeof useEmilDeck> | null = null;
function Capture(): null {
  ctx = useEmilDeck();
  return null;
}

function Harness({
  source,
  onChange,
}: {
  source: string;
  onChange?: (deck: DeckModel) => void;
}): React.JSX.Element {
  const [historyEl, setHistoryEl] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <div ref={setHistoryEl} />
      <Deck source={source} onChange={onChange}>
        <Capture />
        <UndoRedoControls historyEl={historyEl} />
      </Deck>
    </>
  );
}

describe('UndoRedoControls', () => {
  test('both buttons start disabled', () => {
    render(<Harness source={SRC} />);
    expect(
      screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled'),
    ).toBe(true);
    expect(
      screen.getByRole('button', { name: 'Redo' }).hasAttribute('disabled'),
    ).toBe(true);
  });

  test('the buttons are icon-only: named by aria-label, no visible text, decorative icon, tooltip on focus', () => {
    render(<Harness source={SRC} />);
    for (const name of ['Undo', 'Redo']) {
      const button = screen.getByRole('button', { name });
      expect(button.textContent).toBe('');
      expect(button.getAttribute('aria-label')).toBe(name);
      expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe(
        'true',
      );
    }
    // Disabled buttons do not take focus; edit first so Undo can show its hint.
    act(() => ctx!.editSlide(0, '# Edited\n\nfirst paragraph'));
    act(() => screen.getByRole('button', { name: 'Undo' }).focus());
    expect(screen.getByRole('tooltip').textContent).toMatch(
      /^Undo \((⌘Z|Ctrl\+Z)\)$/,
    );
  });

  test('clicking Undo/Redo drives the same history as the keyboard shortcut', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(<Harness source={SRC} onChange={onChange} />);
    const original = ctx!.deck.slides[0]!.source;

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onChange).not.toHaveBeenCalled();

    act(() => ctx!.editSlide(0, '# Edited\n\nfirst paragraph'));
    expect(
      screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled'),
    ).toBe(false);
    expect(
      screen.getByRole('button', { name: 'Redo' }).hasAttribute('disabled'),
    ).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(ctx!.deck.slides[0]!.source).toBe(original);
    expect(
      screen.getByRole('button', { name: 'Redo' }).hasAttribute('disabled'),
    ).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Redo' }));
    expect(ctx!.deck.slides[0]!.source).toBe('# Edited\n\nfirst paragraph');
    expect(
      screen.getByRole('button', { name: 'Redo' }).hasAttribute('disabled'),
    ).toBe(true);
  });
});

describe('Tauri "Edit" menu wiring (issue #130)', () => {
  const listenMock = vi.mocked(listen);

  afterEach(() => {
    listenMock.mockReset();
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
  });

  /** Handlers registered via the mocked `listen`, keyed by event name. */
  function captureHandlers(): Map<string, (event: Event<unknown>) => void> {
    const handlers = new Map<string, (event: Event<unknown>) => void>();
    listenMock.mockImplementation(async (event, handler) => {
      handlers.set(event as string, handler);
      return (() => {}) as UnlistenFn;
    });
    return handlers;
  }

  test('registers editor-undo/editor-redo listeners only under the Tauri runtime', async () => {
    render(<Harness source={SRC} />);
    expect(listenMock).not.toHaveBeenCalled();
    cleanup();

    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    const handlers = captureHandlers();
    render(<Harness source={SRC} />);
    await act(async () => {
      await Promise.resolve();
    });

    expect([...handlers.keys()].sort()).toEqual(['editor-redo', 'editor-undo']);
  });

  test('the editor-undo/editor-redo events drive the same undo/redo as the buttons', async () => {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    const handlers = captureHandlers();
    render(<Harness source={SRC} />);
    await act(async () => {
      await Promise.resolve();
    });
    const original = ctx!.deck.slides[0]!.source;

    act(() => ctx!.editSlide(0, '# Edited\n\nfirst paragraph'));
    expect(ctx!.deck.slides[0]!.source).toBe('# Edited\n\nfirst paragraph');

    act(() => handlers.get('editor-undo')!({} as Event<unknown>));
    expect(ctx!.deck.slides[0]!.source).toBe(original);

    act(() => handlers.get('editor-redo')!({} as Event<unknown>));
    expect(ctx!.deck.slides[0]!.source).toBe('# Edited\n\nfirst paragraph');
  });
});
