/**
 * The runtime stylesheet, injected on enhance and removed on destroy. Deck-mode
 * visibility itself (show only the current slide) is core's job, not this
 * stylesheet's: `base.css` already hides every `.slide:not([data-emiljs-current])`
 * (SPEC A22), and the runtime only ever moves *which* slide carries that marker
 * (`deck.ts`'s `render()`) as the user navigates — it asserts no `display` of
 * its own, so a theme's own `display` on the shown slide is never overridden
 * (issue #75). This stylesheet owns step hiding (in a cascade layer) and the optional
 * transition. Motion is gated behind `prefers-reduced-motion: no-preference`
 * so reduced-motion users get instant, animation-free changes.
 */
export const RUNTIME_STYLE_ID = 'emiljs-runtime-style';

/*
 * The step hide rule lives in a cascade layer, so any unlayered author or theme
 * rule beats it without `!important` (and, by the same token, an unlayered
 * `visibility: visible` on a step defeats the hiding). It keeps layout, so
 * nothing reflows as steps appear. `reveal=none` opts an element out.
 */
export const STEPS_CSS = `
@layer emiljs.steps {
  .emiljs [data-emiljs-step-state="before"]:not([data-step-reveal="none"]) { visibility: hidden; }
}
`;

export const RUNTIME_CSS = `${STEPS_CSS}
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
