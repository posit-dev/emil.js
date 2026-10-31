import { makeDeck, type DeckSpec } from './support.js';

// The helper itself ships as `@emiljs/runtime/testing`; the tests use it from source.
export {
  converge,
  settle,
  snapshotAttrs,
  type Convergence,
} from '../src/testing.js';

/** A deck of `count` slides whose first slide gets `html` appended. */
export function deckWith(html: string, spec: Partial<DeckSpec> = {}) {
  const root = makeDeck({ count: 2, ...spec });
  root
    .querySelectorAll('section.slide')[0]!
    .insertAdjacentHTML('beforeend', html);
  return root;
}
