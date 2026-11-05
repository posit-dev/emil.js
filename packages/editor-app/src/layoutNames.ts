/**
 * Layout names in template mode (issue #345). A layout is a slide of the
 * deck-local template with a `layout-name` frontmatter key (SPEC A27). The
 * layer merge keys on that name, so in template mode a name must be present and
 * unique: these pure helpers decide what a rename may become and what a new or
 * copied layout is called.
 */
import type { Slide } from '@emiljs/core';

/** The slide's `layout-name`, or `undefined` when it has none. */
export function layoutNameOf(slide: Slide): string | undefined {
  const name = slide.frontmatter?.['layout-name'];
  return typeof name === 'string' ? name : undefined;
}

/** Why a name cannot be used, or `null` when it can. `others` are the other layouts' names. */
export function layoutNameProblem(
  name: string,
  others: Iterable<string>,
): 'empty' | 'duplicate' | null {
  const trimmed = name.trim();
  if (trimmed === '') return 'empty';
  for (const other of others) {
    if (other.trim().toLowerCase() === trimmed.toLowerCase()) {
      return 'duplicate';
    }
  }
  return null;
}

/** `base` if free, else `base 2`, `base 3`, ... so a copy never shadows the layout it came from. */
export function uniqueLayoutName(
  base: string,
  taken: Iterable<string>,
): string {
  const used = new Set([...taken].map((name) => name.trim().toLowerCase()));
  const stem = base.trim() === '' ? 'Layout' : base.trim();
  if (!used.has(stem.toLowerCase())) return stem;
  for (let n = 2; ; n += 1) {
    const candidate = `${stem} ${n}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}

/** Every layout name in a deck, in order. */
export function layoutNames(slides: readonly Slide[]): string[] {
  return slides.flatMap((slide) => {
    const name = layoutNameOf(slide);
    return name === undefined ? [] : [name];
  });
}
