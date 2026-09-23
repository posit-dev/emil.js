/**
 * Structural, UI-independent deck edits (DESIGN 5.8, 5.11): pure functions
 * over the parsed `Deck` that a caller re-serializes to write back to source.
 * No React/editor dependency, so an MCP tool, the CLI, or a test can call the
 * same primitive the editor's write-back layer uses.
 */
import type { Deck, Slide } from './types.js';
import { generateUid } from './uid.js';

/** Assigns a `uid` (SPEC A15) to a slide that doesn't have one yet, writing it into frontmatter so it round-trips through `serialize`. */
function ensureUid(slide: Slide): Slide {
  if (slide.uid) return slide;
  const uid = generateUid();
  return {
    ...slide,
    uid,
    frontmatter: { ...(slide.frontmatter ?? {}), uid },
  };
}

/**
 * Moves the slide at `from` to `to`, shifting the slides between them.
 * Out-of-range or no-op indices return `deck` unchanged. Every slide gets a
 * stable `uid` (assigning one if missing) so the move, and any later
 * reference to "this slide," survives the position change.
 */
export function moveSlide(deck: Deck, from: number, to: number): Deck {
  const { slides } = deck;
  if (
    from === to ||
    from < 0 ||
    to < 0 ||
    from >= slides.length ||
    to >= slides.length
  ) {
    return deck;
  }

  const next = slides.map(ensureUid);
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved!);

  return { ...deck, slides: next };
}

/**
 * Where index `p` in the pre-move slide order ends up after a
 * `moveSlide(deck, from, to)` call with the same `from`/`to`. Lets a caller
 * that's tracking a slide by position (e.g. the currently displayed index)
 * follow the same slide across the move instead of landing on whatever slide
 * now occupies its old position.
 */
export function mapIndexAfterMove(p: number, from: number, to: number): number {
  if (from === to) return p;
  if (p === from) return to;
  if (from < to) return p > from && p <= to ? p - 1 : p;
  return p >= to && p < from ? p + 1 : p;
}
