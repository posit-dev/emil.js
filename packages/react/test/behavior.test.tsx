/**
 * Behavior parity (react.md §3/§4 M4.b): a React-hosted deck must navigate,
 * step fragments, honor the media horizon, announce, and tear down identically
 * to `@emiljs/runtime`. These mirror `@emiljs/runtime`'s `deck.test.ts` against
 * the React renderer, driving it through the same `KeyboardEvent.key` bindings
 * and the `useEmilDeck()` controls.
 */
import { normalize } from '@emiljs/contract/normalizer';
import { RUNTIME_CSS, RUNTIME_STYLE_ID } from '@emiljs/runtime';
import { act, cleanup, render } from '@testing-library/react';
import { Window as HappyWindow } from 'happy-dom';
import { StrictMode } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Deck } from '../src/index.js';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** Build Markdown for a deck; fragments/media are authored as raw HTML (Stage 0). */
function deckSource(
  count: number,
  opts: {
    fragments?: Record<number, number>;
    media?: Record<number, number>;
  } = {},
): string {
  const { fragments = {}, media = {} } = opts;
  const slides: string[] = [];
  for (let i = 0; i < count; i++) {
    let body = `# Slide ${i + 1}\n`;
    for (let f = 0; f < (fragments[i] ?? 0); f++) {
      body += `\n<p data-fragment>fragment ${f + 1}</p>\n`;
    }
    for (let m = 0; m < (media[i] ?? 0); m++) {
      body += `\n<img data-src="slide${i}-img${m}.png">\n`;
    }
    slides.push(body);
  }
  return slides.join('\n\n***\n\n');
}

function root(): HTMLElement {
  const el = document.querySelector<HTMLElement>('.emiljs');
  if (!el) throw new Error('no .emiljs container rendered');
  return el;
}

const sections = () =>
  Array.from(root().querySelectorAll<HTMLElement>('section.slide'));

const currentIndex = () =>
  sections().findIndex((s) => s.hasAttribute('data-emiljs-current'));

function press(key: string): void {
  act(() => {
    root().dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    );
  });
}

describe('deck-mode activation', () => {
  test('enhances to deck mode and shows only the current slide', () => {
    render(<Deck source={deckSource(3)} mode="deck" />);
    expect(root().getAttribute('data-mode')).toBe('deck');
    expect(document.getElementById(RUNTIME_STYLE_ID)).not.toBeNull();
    expect(currentIndex()).toBe(0);
  });

  test('scroll mode does not activate deck behavior', () => {
    render(<Deck source={deckSource(3)} mode="scroll" />);
    expect(root().getAttribute('data-mode')).toBe('scroll');
    expect(document.getElementById(RUNTIME_STYLE_ID)).toBeNull();
    // The first slide still statically defaults to current (SPEC A22, every
    // mode); what's absent here is the deck controller actually driving it.
    expect(currentIndex()).toBe(0);
  });
});

describe('navigation (event.key)', () => {
  test('next/prev move and clamp at the ends', () => {
    render(<Deck source={deckSource(3)} mode="deck" />);
    press('ArrowUp'); // prev, clamped
    expect(currentIndex()).toBe(0);
    press('ArrowDown'); // next
    expect(currentIndex()).toBe(1);
    press('End');
    expect(currentIndex()).toBe(2);
    press('ArrowDown'); // clamped at last
    expect(currentIndex()).toBe(2);
    press('Home');
    expect(currentIndex()).toBe(0);
  });

  test('loop wraps at the edges', () => {
    render(
      <Deck source={deckSource(3)} mode="deck" options={{ loop: true }} />,
    );
    press('ArrowUp');
    expect(currentIndex()).toBe(2);
    press('ArrowDown');
    expect(currentIndex()).toBe(0);
  });

  test('announces the current slide in the live region', () => {
    render(<Deck source={deckSource(4)} mode="deck" />);
    const live = root().querySelector('.emiljs-live')!;
    expect(live.textContent).toBe('Slide 1 of 4');
    press('ArrowDown');
    expect(live.textContent).toBe('Slide 2 of 4');
  });
});

describe('fragments', () => {
  test('start hidden, step reveals, then advance to the next slide', () => {
    render(
      <Deck source={deckSource(2, { fragments: { 0: 2 } })} mode="deck" />,
    );
    // Query fresh each time: React re-renders the slide on state change.
    const hidden = () =>
      sections()[0]!.querySelectorAll('[data-emiljs-fragment-hidden]').length;

    expect(hidden()).toBe(2); // all hidden on enter
    press('ArrowRight'); // nextStep
    expect(hidden()).toBe(1);
    press('ArrowRight');
    expect(hidden()).toBe(0);
    press('ArrowRight'); // past last fragment -> next slide
    expect(currentIndex()).toBe(1);
  });
});

describe('media horizon', () => {
  test('only activates media within the horizon', () => {
    render(
      <Deck
        source={deckSource(5, { media: { 0: 1, 1: 1, 2: 1, 3: 1, 4: 1 } })}
        mode="deck"
        options={{ mediaDistance: 1 }}
      />,
    );
    const activated = (i: number) =>
      sections()[i]!.querySelector('img')!.hasAttribute('src');
    expect(activated(0)).toBe(true);
    expect(activated(1)).toBe(true);
    expect(activated(2)).toBe(false); // outside horizon
    expect(activated(4)).toBe(false);

    press('End'); // go to last
    expect(activated(3)).toBe(true);
    expect(activated(4)).toBe(true);
  });
});

describe('reduced motion (a11y parity)', () => {
  test('the injected stylesheet gates transitions behind prefers-reduced-motion', () => {
    render(
      <Deck
        source={deckSource(2)}
        mode="deck"
        options={{ transition: 'fade' }}
      />,
    );
    const style = document.getElementById(RUNTIME_STYLE_ID)!;
    expect(style.textContent).toBe(RUNTIME_CSS);
    expect(style.textContent).toMatch(
      /prefers-reduced-motion:\s*no-preference/,
    );
  });
});

describe('teardown (non-load-bearing, StrictMode-safe)', () => {
  test('unmount restores the static artifact and removes the stylesheet', () => {
    const staticSource = deckSource(3, { fragments: { 0: 2 } });
    // Reference: what the static (scroll) container looks like.
    const ref = render(<Deck source={staticSource} mode="scroll" />);
    const before = normalize(root().outerHTML);
    ref.unmount();

    const deck = render(<Deck source={staticSource} mode="deck" />);
    deck.unmount();
    // After unmount the container is gone; assert no residue leaked to <head>.
    expect(document.getElementById(RUNTIME_STYLE_ID)).toBeNull();

    // Re-render statically: the DOM matches the original static artifact.
    render(<Deck source={staticSource} mode="scroll" />);
    expect(normalize(root().outerHTML)).toBe(before);
  });

  test('StrictMode double-invoke leaves a single clean deck', () => {
    render(
      <StrictMode>
        <Deck source={deckSource(3, { fragments: { 0: 2 } })} mode="deck" />
      </StrictMode>,
    );
    // Exactly one runtime stylesheet, deck active, slide 0 current.
    expect(document.querySelectorAll(`#${RUNTIME_STYLE_ID}`).length).toBe(1);
    expect(root().getAttribute('data-mode')).toBe('deck');
    expect(currentIndex()).toBe(0);
  });
});

describe('presenter view (SPEC A42)', () => {
  const NOTES_SRC = `# One\n\n::: notes\nFirst slide notes.\n:::\n\n***\n\n# Two\n\n::: notes\nSecond slide notes.\n:::\n`;

  const popup = (): Window & typeof globalThis =>
    new HappyWindow({ url: 'about:blank' }) as unknown as Window &
      typeof globalThis;

  test('S opens the view, which follows the deck and shows the notes', () => {
    const win = popup();
    vi.spyOn(window, 'open').mockReturnValue(win);
    render(<Deck source={NOTES_SRC} mode="deck" />);

    press('s');
    expect(window.open).toHaveBeenCalledTimes(1);
    expect(win.document.querySelector('.pv-count')?.textContent).toBe(
      'Slide 1 of 2',
    );
    expect(win.document.querySelector('.pv-notes')?.textContent).toContain(
      'First slide notes.',
    );

    press('PageDown');
    expect(win.document.querySelector('.pv-count')?.textContent).toBe(
      'Slide 2 of 2',
    );
    expect(win.document.querySelector('.pv-notes')?.textContent).toContain(
      'Second slide notes.',
    );
  });

  test('keys in the popup drive the React deck', () => {
    const win = popup();
    vi.spyOn(window, 'open').mockReturnValue(win);
    render(<Deck source={NOTES_SRC} mode="deck" />);
    press('s');

    act(() => {
      win.document.body.dispatchEvent(
        new win.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
      );
    });
    expect(currentIndex()).toBe(1);
  });

  test('unmounting closes it, and `presenter: false` leaves S unbound', () => {
    const win = popup();
    const close = vi.spyOn(win, 'close');
    const open = vi.spyOn(window, 'open').mockReturnValue(win);
    const view = render(<Deck source={NOTES_SRC} mode="deck" />);
    press('s');
    view.unmount();
    expect(close).toHaveBeenCalledTimes(1);

    render(
      <Deck source={NOTES_SRC} mode="deck" options={{ presenter: false }} />,
    );
    press('s');
    expect(open).toHaveBeenCalledTimes(1);
  });

  test('scroll mode has no presenter view', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(popup());
    render(<Deck source={NOTES_SRC} mode="scroll" />);
    press('s');
    expect(open).not.toHaveBeenCalled();
  });
});
