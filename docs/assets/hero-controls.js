// Controls under the home page's hero deck: Previous, Next and Show source.
// The deck lives in a same-origin iframe, so a synthetic arrow key on its root
// drives the runtime.
document.addEventListener('DOMContentLoaded', () => {
  const frame = document.querySelector('.deckframe iframe');
  if (!frame) return;

  const keys = { prev: 'ArrowLeft', next: 'ArrowRight' };
  document.querySelectorAll('.deckctl button[data-deck]').forEach((btn) => {
    const key = keys[btn.dataset.deck];
    if (!key) return;
    btn.addEventListener('click', () => {
      const doc = frame.contentDocument;
      const root = doc && doc.querySelector('.emiljs');
      if (!root) return;
      root.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
      );
    });
  });

  // Show source: the source card hops over the deck (see .decksrc in theme.scss).
  const toggle = document.querySelector('[data-deck=source]');
  const pane = document.getElementById('hero-source');
  const stage = document.querySelector('.stage');
  const deck = document.querySelector('.deckframe');
  if (!toggle || !pane || !stage || !deck) return;
  let loaded = false;
  toggle.addEventListener('click', async () => {
    const open = stage.dataset.view !== 'source';
    if (open && !loaded) {
      try {
        const res = await fetch('assets/hero-deck/deck.md');
        if (!res.ok) throw new Error(String(res.status));
        pane.querySelector('code').textContent = await res.text();
        loaded = true;
      } catch {
        pane.querySelector('code').textContent = 'Could not load the source.';
      }
    }
    stage.classList.remove('to-source', 'to-slides');
    void stage.offsetWidth; // restart the animation if clicked mid-hop
    stage.classList.add(open ? 'to-source' : 'to-slides');
    stage.dataset.view = open ? 'source' : 'slides';
    pane.toggleAttribute('inert', !open);
    pane.setAttribute('aria-hidden', String(!open));
    deck.toggleAttribute('inert', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? 'Show slides' : 'Show source';
    if (open) pane.focus({ preventScroll: true });
  });
  stage.addEventListener('animationend', (e) => {
    if (e.target === pane) stage.classList.remove('to-source', 'to-slides');
  });
});
