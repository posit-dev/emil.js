/**
 * Diffs between two decks. `diffDecks` is the structural summary a reviewer
 * reads first (which slides moved, changed, appeared); `lineDiff` is the
 * line-level view of the serialized text, which is what lands in version control.
 */
import type { Deck, Slide } from '@emiljs/core';
import type { Change } from './skill.js';

const slideKey = (slide: Slide): string =>
  JSON.stringify([slide.frontmatter, slide.source]);

/** Indices into `seq` of one longest strictly increasing subsequence. */
function longestIncreasing(seq: number[]): Set<number> {
  const best: number[] = seq.map(() => 1);
  const prev: number[] = seq.map(() => -1);
  let end = -1;
  for (let i = 0; i < seq.length; i++) {
    for (let j = 0; j < i; j++) {
      if (seq[j]! < seq[i]! && best[j]! + 1 > best[i]!) {
        best[i] = best[j]! + 1;
        prev[i] = j;
      }
    }
    if (end === -1 || best[i]! > best[end]!) end = i;
  }
  const keep = new Set<number>();
  for (let i = end; i !== -1 && i >= 0; i = prev[i]!) keep.add(i);
  return keep;
}

/**
 * What changed from `before` to `after`. Slides carry no identity beyond a
 * positional id that renumbers on reorder, so they are matched by content:
 * identical slides pair up in order, and a slide that is unmatched at the same
 * position in both decks is a modification. A matched slide counts as moved
 * only if it is not part of the longest run that kept its relative order, so
 * moving one slide reports one move, not a shift of everything between.
 */
export function diffDecks(before: Deck, after: Deck): Change[] {
  const changes: Change[] = [];

  if (
    JSON.stringify(before.frontmatter) !== JSON.stringify(after.frontmatter)
  ) {
    changes.push({ kind: 'document' });
  }

  const pool = new Map<string, number[]>();
  before.slides.forEach((slide, i) => {
    const key = slideKey(slide);
    pool.set(key, [...(pool.get(key) ?? []), i]);
  });

  const pairs: { from: number; to: number }[] = [];
  const matchedBefore = new Set<number>();
  const matchedAfter = new Set<number>();
  after.slides.forEach((slide, to) => {
    const from = pool.get(slideKey(slide))?.shift();
    if (from === undefined) return;
    pairs.push({ from, to });
    matchedBefore.add(from);
    matchedAfter.add(to);
  });

  // Moves: slides outside the longest order-preserving run.
  const keep = longestIncreasing(pairs.map((p) => p.from));
  pairs.forEach((p, i) => {
    if (!keep.has(i)) changes.push({ kind: 'moved', from: p.from, to: p.to });
  });

  // Modifications: unmatched on both sides at the same position.
  const modified = new Set<number>();
  const length = Math.max(before.slides.length, after.slides.length);
  for (let i = 0; i < length; i++) {
    const b = before.slides[i];
    const a = after.slides[i];
    if (!b || !a || matchedBefore.has(i) || matchedAfter.has(i)) continue;
    const fields: ('frontmatter' | 'source')[] = [];
    if (JSON.stringify(b.frontmatter) !== JSON.stringify(a.frontmatter)) {
      fields.push('frontmatter');
    }
    if (b.source !== a.source) fields.push('source');
    modified.add(i);
    changes.push({ kind: 'modified', from: i, to: i, fields });
  }

  before.slides.forEach((_, i) => {
    if (!matchedBefore.has(i) && !modified.has(i)) {
      changes.push({ kind: 'removed', index: i });
    }
  });
  after.slides.forEach((_, i) => {
    if (!matchedAfter.has(i) && !modified.has(i)) {
      changes.push({ kind: 'added', index: i });
    }
  });

  return changes;
}

export interface DiffLine {
  op: ' ' | '+' | '-';
  text: string;
}

/** A line diff of two texts (longest common subsequence), keeping unchanged lines. */
export function lineDiff(a: string, b: string): DiffLine[] {
  const x = a.split('\n');
  const y = b.split('\n');

  let start = 0;
  while (start < x.length && start < y.length && x[start] === y[start]) start++;
  let endX = x.length;
  let endY = y.length;
  while (endX > start && endY > start && x[endX - 1] === y[endY - 1]) {
    endX--;
    endY--;
  }

  const mid = x.slice(start, endX);
  const midB = y.slice(start, endY);
  const table: Uint32Array[] = Array.from(
    { length: mid.length + 1 },
    () => new Uint32Array(midB.length + 1),
  );
  for (let i = mid.length - 1; i >= 0; i--) {
    for (let j = midB.length - 1; j >= 0; j--) {
      table[i]![j] =
        mid[i] === midB[j]
          ? table[i + 1]![j + 1]! + 1
          : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
    }
  }

  const out: DiffLine[] = x.slice(0, start).map((text) => ({ op: ' ', text }));
  let i = 0;
  let j = 0;
  while (i < mid.length && j < midB.length) {
    if (mid[i] === midB[j]) {
      out.push({ op: ' ', text: mid[i]! });
      i++;
      j++;
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) {
      out.push({ op: '-', text: mid[i++]! });
    } else {
      out.push({ op: '+', text: midB[j++]! });
    }
  }
  while (i < mid.length) out.push({ op: '-', text: mid[i++]! });
  while (j < midB.length) out.push({ op: '+', text: midB[j++]! });
  for (const text of x.slice(endX)) out.push({ op: ' ', text });
  return out;
}

export function diffStats(lines: DiffLine[]): {
  added: number;
  removed: number;
} {
  return {
    added: lines.filter((l) => l.op === '+').length,
    removed: lines.filter((l) => l.op === '-').length,
  };
}
