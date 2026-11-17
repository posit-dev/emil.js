/**
 * `serialize` reconstructs Markdown source from a parsed `Deck`, through the
 * structure rather than by regex-patching the original text (DESIGN 3, 5.8).
 * This is what the editor and AI skills write back through. `parse` and
 * `serialize` are inverses across the parsed representation: `serialize(parse(x))`
 * is idempotent.
 */
import { stringify as stringifyYaml } from 'yaml';
import { originalFrontmatterSource } from './frontmatterSource.js';
import type { Deck } from './types.js';

function fence(obj: Record<string, unknown>): string {
  // Unchanged frontmatter keeps its original text (issue #350).
  const original = originalFrontmatterSource(obj);
  if (original !== null) return `---\n${original}\n---`;
  // yaml.stringify appends a trailing newline; trim it so the fence is tight.
  return `---\n${stringifyYaml(obj).trimEnd()}\n---`;
}

function buildPrefix(deck: Deck): string | null {
  const hasDocumentFrontmatter = Object.keys(deck.frontmatter).length > 0;
  if (hasDocumentFrontmatter) {
    return fence(deck.frontmatter as Record<string, unknown>);
  }
  if (deck.slides[0]?.frontmatter) {
    // Without this, slide 1's leading fence would sit at position zero and
    // `parse` (via `preparse`'s `extractLeadingFrontmatter`) would read it as
    // document frontmatter instead — the two are positionally indistinguishable
    // otherwise. An explicit empty fence disambiguates.
    return fence({});
  }
  return null;
}

function buildSlideBlocks(deck: Deck): string[] {
  return deck.slides.map((slide) => {
    const block: string[] = [];
    if (slide.frontmatter && Object.keys(slide.frontmatter).length > 0) {
      block.push(fence(slide.frontmatter));
    }
    if (slide.source) block.push(slide.source);
    return block.join('\n\n');
  });
}

export function serialize(deck: Deck): string {
  const parts: string[] = [];

  const prefix = buildPrefix(deck);
  if (prefix !== null) parts.push(prefix);

  // The document block, when present, sits directly above slide 1's block.
  const body = buildSlideBlocks(deck).join('\n\n***\n\n');
  parts.push(body);

  return parts.join('\n\n').trimEnd() + '\n';
}

/**
 * The character offset of each slide's block within `serialize(deck)`'s
 * output, mirroring `serialize`'s own prefix/join logic so the two never
 * drift apart. Used by editors to scroll a rendered source view to the
 * slide the user is currently on (issue #198).
 */
export function getSlideSourceOffsets(deck: Deck): number[] {
  const prefix = buildPrefix(deck);
  let offset = prefix !== null ? prefix.length + '\n\n'.length : 0;

  const offsets: number[] = [];
  const slideBlocks = buildSlideBlocks(deck);
  slideBlocks.forEach((block, i) => {
    offsets.push(offset);
    offset += block.length;
    if (i < slideBlocks.length - 1) offset += '\n\n***\n\n'.length;
  });
  return offsets;
}
