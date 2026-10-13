/**
 * The embedded build's highlighter loader: the sync counterpart of
 * `../highlight.ts`. It statically imports the curated Shiki set (the single
 * file cannot load grammars on demand), so it lives here, outside the library
 * entry, and only the bundle pays for it.
 */
import type { DocumentConfig } from '@emiljs/core';
import {
  createEmbeddedHighlighter,
  fenceLanguages,
} from '@emiljs/highlight-shiki/embedded';
import type { Highlighter } from '../highlight.js';

export function loadEmbeddedHighlighter(
  frontmatter: Pick<DocumentConfig, 'shiki' | 'shiki-style'>,
  source: string,
): Highlighter | undefined {
  if (frontmatter.shiki !== true) return undefined;
  return createEmbeddedHighlighter({
    theme: frontmatter['shiki-style'],
    langs: fenceLanguages(source),
  });
}
