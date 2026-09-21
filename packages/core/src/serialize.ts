/**
 * `serialize` reconstructs Markdown source from a parsed `Deck`, through the
 * structure rather than by regex-patching the original text (DESIGN 3, 5.8).
 * This is what the editor and AI skills write back through. `parse` and
 * `serialize` are inverses across the parsed representation: `serialize(parse(x))`
 * is idempotent.
 */
import { stringify as stringifyYaml } from 'yaml';
import type { Deck } from './types.js';

function fence(obj: Record<string, unknown>): string {
  // yaml.stringify appends a trailing newline; trim it so the fence is tight.
  return `---\n${stringifyYaml(obj).trimEnd()}\n---`;
}

export function serialize(deck: Deck): string {
  const parts: string[] = [];

  const hasDocumentFrontmatter = Object.keys(deck.frontmatter).length > 0;
  if (hasDocumentFrontmatter) {
    parts.push(fence(deck.frontmatter as Record<string, unknown>));
  } else if (deck.slides[0]?.frontmatter) {
    // Without this, slide 1's leading fence would sit at position zero and
    // `parse` (via `preparse`'s `extractLeadingFrontmatter`) would read it as
    // document frontmatter instead — the two are positionally indistinguishable
    // otherwise. An explicit empty fence disambiguates.
    parts.push(fence({}));
  }

  const slideBlocks = deck.slides.map((slide) => {
    const block: string[] = [];
    if (slide.frontmatter && Object.keys(slide.frontmatter).length > 0) {
      block.push(fence(slide.frontmatter));
    }
    if (slide.source) block.push(slide.source);
    return block.join('\n\n');
  });

  // The document block, when present, sits directly above slide 1's block.
  const body = slideBlocks.join('\n\n***\n\n');
  parts.push(body);

  return parts.join('\n\n').trimEnd() + '\n';
}
