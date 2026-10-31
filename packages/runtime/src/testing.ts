/**
 * Testing helpers for code that runs on steps (`@emiljs/runtime/testing`). Not
 * part of the runtime a deck ships; import it from a test.
 *
 * The convergence check is the generalization of "test every direction,
 * twice": run a sequence of moves as fast as a user could make them (no waiting
 * between), let everything settle, and require the DOM a behavior manages to
 * equal what a direct jump to the same place produces. A behavior that is an
 * absolute function of the step passes by construction; one that keeps a
 * counter, or reverses by hand, does not.
 *
 * Pair it with `enhance(root, { instant: true })` and `deck.steps.idle()` so a
 * test waits on a marker (`data-emiljs-steps-busy` is on the container while
 * anything is in flight) instead of a timeout.
 */
import { enhance } from './deck.js';
import type { EmilDeck } from './types.js';

export interface Convergence {
  /** Fresh markup for the deck under test, attached to the document. */
  build(): HTMLElement;
  /** Register behaviors (and do any async set-up). */
  setup(deck: EmilDeck): void | Promise<void>;
  /** Serialize what the behaviors manage. */
  observe(root: HTMLElement): string;
  /** The moves, with no waiting in between. */
  moves(deck: EmilDeck): void;
}

export interface ConvergenceResult {
  /** What `observe` saw after the moves. */
  moved: string;
  /** What it saw after a jump to where the moves ended. */
  jumped: string;
  /** Where the moves ended. */
  at: { index: number; step: number };
}

const hashFor = (slide: number, step: number) =>
  `/#s${slide + 1}${step > 0 ? `/${step}` : ''}`;

/** Resolve once microtasks have run and nothing is in flight. */
export async function settle(deck: EmilDeck): Promise<void> {
  await Promise.resolve();
  await deck.steps.idle();
}

/**
 * Run `moves`, then compare with a jump to where they ended. The caller asserts
 * `moved === jumped`. Uses the URL hash for the jump, so it needs a `location`
 * and `history` (a browser or happy-dom).
 */
export async function converge(c: Convergence): Promise<ConvergenceResult> {
  history.replaceState(null, '', '/');
  const root = c.build();
  const deck = enhance(root, { hash: true, instant: true });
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
  const again = enhance(fresh, { hash: true, instant: true });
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

/** The attributes named in `names`, on every element that has one, as a stable string. */
export function snapshotAttrs(root: ParentNode, names: string[]): string {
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
