import { enhance } from '../src/deck.js';
import type { EmilDeck } from '../src/types.js';
import { makeDeck, type DeckSpec } from './support.js';

/**
 * The convergence check, the generalization of "test every direction, twice":
 * run a sequence of moves as fast as a user could make them (no waiting
 * between), let everything settle, and require the DOM a behavior manages to
 * equal what a direct jump to the same place produces. A behavior that is an
 * absolute function of the step passes by construction; one that keeps a
 * counter, or reverses by hand, does not.
 */
export interface Convergence {
  /** Fresh markup for the deck under test. */
  build(): HTMLElement;
  /** Register behaviors (and do any async set-up). */
  setup(deck: EmilDeck): void | Promise<void>;
  /** Serialize what the behaviors manage. */
  observe(root: HTMLElement): string;
  /** The moves, with no waiting in between. */
  moves(deck: EmilDeck): void;
}

const hashFor = (slide: number, step: number) =>
  `/#s${slide + 1}${step > 0 ? `/${step}` : ''}`;

async function settle(deck: EmilDeck): Promise<void> {
  await Promise.resolve();
  await deck.steps.idle();
}

/** Run `moves`, then compare with a jump to where they ended. Returns both observations. */
export async function converge(
  c: Convergence,
): Promise<{ moved: string; jumped: string; at: { index: number; step: number } }> {
  history.replaceState(null, '', '/');
  const root = c.build();
  const deck = enhance(root, { hash: true, transition: false });
  const at = { index: 0, step: 0 };
  const track = (p: { index: number; step: number }) => {
    at.index = p.index;
    at.step = p.step;
  };
  deck.on('slidechange', track);
  deck.on('stepchange', track);
  await c.setup(deck);
  await settle(deck);
  c.moves(deck);
  await settle(deck);
  const moved = c.observe(root);
  deck.destroy();
  root.remove();

  history.replaceState(null, '', '/');
  const fresh = c.build();
  const again = enhance(fresh, { hash: true, transition: false });
  await c.setup(again);
  await settle(again);
  // A jump (instant, absolute) to where the moves ended.
  history.replaceState(null, '', hashFor(at.index, at.step));
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  await settle(again);
  const jumped = c.observe(fresh);
  again.destroy();
  fresh.remove();
  history.replaceState(null, '', '/');
  return { moved, jumped, at: { ...at } };
}

/** A deck of `count` slides whose first slide gets `html` appended. */
export function deckWith(html: string, spec: Partial<DeckSpec> = {}) {
  const root = makeDeck({ count: 2, ...spec });
  root
    .querySelectorAll('section.slide')[0]!
    .insertAdjacentHTML('beforeend', html);
  return root;
}

/** The attributes named in `names`, on every element that has one, as a stable string. */
export function snapshotAttrs(root: HTMLElement, names: string[]): string {
  const sel = names.map((n) => `[${n}]`).join(',');
  return Array.from(root.querySelectorAll(sel))
    .map(
      (el) =>
        `${el.id || el.tagName.toLowerCase()}{${names
          .filter((n) => el.hasAttribute(n))
          .map((n) => `${n}=${el.getAttribute(n)}`)
          .join(' ')}}`,
    )
    .join(' ');
}
