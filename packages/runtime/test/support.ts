/** Build a contract-shaped `.emiljs` deck in the DOM for runtime tests. */
export interface DeckSpec {
  count: number;
  steps?: Record<number, number>; // slide index -> step count
  media?: Record<number, number>; // slide index -> deferred-media count
}

export function makeDeck(spec: DeckSpec): HTMLElement {
  const { count, steps = {}, media = {} } = spec;
  const root = document.createElement('div');
  root.className = 'emiljs';
  root.setAttribute('data-mode', 'scroll');
  root.setAttribute('lang', 'en');
  root.setAttribute('dir', 'ltr');
  root.setAttribute('tabindex', '0');

  const live = document.createElement('div');
  live.className = 'emiljs-live';
  live.setAttribute('aria-live', 'polite');
  live.setAttribute('aria-atomic', 'true');
  root.appendChild(live);

  for (let i = 0; i < count; i++) {
    const s = document.createElement('section');
    s.className = 'slide';
    s.id = `s${i + 1}`;
    // Contract SPEC A22: the first slide always carries this by default.
    if (i === 0) s.setAttribute('data-emiljs-current', '');
    s.setAttribute('aria-roledescription', 'slide');
    s.setAttribute('aria-label', `Slide ${i + 1} of ${count}`);
    const h = document.createElement('h1');
    h.textContent = `Slide ${i + 1}`;
    s.appendChild(h);

    for (let f = 0; f < (steps[i] ?? 0); f++) {
      const p = document.createElement('p');
      p.setAttribute('data-step', '');
      p.textContent = `step ${f + 1}`;
      s.appendChild(p);
    }
    for (let m = 0; m < (media[i] ?? 0); m++) {
      const img = document.createElement('img');
      img.setAttribute('data-src', `slide${i}-img${m}.png`);
      s.appendChild(img);
    }
    root.appendChild(s);
  }

  document.body.appendChild(root);
  return root;
}

/** Append markup to a slide, before the deck is enhanced. */
export function addToSlide(
  root: HTMLElement,
  index: number,
  html: string,
): void {
  root
    .querySelectorAll('section.slide')
    [index]!.insertAdjacentHTML('beforeend', html);
}

export function press(root: HTMLElement, key: string): void {
  root.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
  );
}

export function cleanup(): void {
  document.body.innerHTML = '';
  document.head.querySelector('#emiljs-runtime-style')?.remove();
}
