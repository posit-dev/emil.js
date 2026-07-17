/**
 * The runtime stylesheet, injected on enhance and removed on destroy. It owns
 * deck-mode visibility (show only the current slide), fragment hiding, and the
 * optional transition. Motion is gated behind `prefers-reduced-motion:
 * no-preference` so reduced-motion users get instant, animation-free changes.
 */
export const RUNTIME_STYLE_ID = 'emiljs-runtime-style';

export const RUNTIME_CSS = `
.emiljs[data-mode="deck"] .slide { display: none !important; }
.emiljs[data-mode="deck"] .slide[data-emiljs-current] { display: block !important; }
.emiljs [data-emiljs-fragment-hidden] { visibility: hidden !important; }
@media (prefers-reduced-motion: no-preference) {
  .emiljs[data-mode="deck"][data-emiljs-transition="fade"] .slide[data-emiljs-current] {
    animation: emiljs-fade 250ms ease both;
  }
  .emiljs[data-mode="deck"][data-emiljs-transition="slide"] .slide[data-emiljs-current] {
    animation: emiljs-slide 250ms ease both;
  }
}
@keyframes emiljs-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes emiljs-slide { from { opacity: 0; transform: translateX(3%); } to { opacity: 1; transform: none; } }
`;

/** Inject the runtime stylesheet once (idempotent). Returns the element. */
export function injectStyle(doc: Document): HTMLStyleEl {
  const existing = doc.getElementById(RUNTIME_STYLE_ID);
  if (existing) return existing as HTMLStyleEl;
  const style = doc.createElement('style');
  style.id = RUNTIME_STYLE_ID;
  style.textContent = RUNTIME_CSS;
  doc.head.appendChild(style);
  return style;
}

type HTMLStyleEl = HTMLStyleElement;
