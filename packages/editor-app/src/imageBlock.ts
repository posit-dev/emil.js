/**
 * Shared image-block Markdown parsing/writing, used by both `ImageToolbar`
 * (replacing an already-filled image, or filling an unfilled one) and
 * `EditorCanvas` (filling an unfilled image placeholder in place from a
 * drop/paste before falling back to appending a new block -- issue #318).
 */
import type { BlockAnchor } from '@emiljs/core';
import {
  blockText,
  isFencedWrapper,
  replaceBlockText,
  wrapBlockText,
} from '@emiljs/editor';

/**
 * This project's own `![alt](src)` image markdown: the `<...>`-wrapped
 * destination form `EditorCanvas`'s drop/paste insert uses for paths
 * containing spaces, an empty `src` (SPEC A26's unfilled-placeholder form,
 * `![alt]()`), and an optional trailing `{...}` attribute span (the
 * placeholder form's `{placeholder="..."}`). The attribute span is matched
 * but discarded on parse, never round-tripped by `imageMarkdown` -- filling
 * or replacing an image always clears placeholder status (SPEC A26's
 * "non-empty src drops the attribute" rule), so there's never a case where
 * writing the attribute back out would be correct.
 */
const IMAGE_MARKDOWN = /^!\[([^\]]*)\]\(<?([^)>]*)>?\)(?:\{[^}]*\})?$/;

export function parseImageMarkdown(
  text: string,
): { alt: string; src: string } | null {
  const match = text.trim().match(IMAGE_MARKDOWN);
  if (!match) return null;
  return { alt: match[1] ?? '', src: match[2] ?? '' };
}

export function imageMarkdown(alt: string, src: string): string {
  const destination = /\s/.test(src) ? `<${src}>` : src;
  return `![${alt}](${destination})`;
}

/** A `data:` URL embedding of `file`'s bytes, for use when there's no deck folder to copy it into. */
export function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/**
 * `block`'s own image markdown within `source`, unwrapped from its
 * position-fenced-div shell (issue #117, SPEC A13) if it has one -- a
 * dragged/resized image's `blockText` returns the wrapper's whole multi-line
 * text (`::: {...}\n![alt](src)\n:::`), not just the image line.
 */
export function readImageBlock(
  source: string,
  block: BlockAnchor,
): { wrapped: boolean; parsed: { alt: string; src: string } | null } {
  const wrapped = isFencedWrapper(source, block);
  const text = blockText(source, block);
  const inner = wrapped ? text.split('\n').slice(1).join('\n') : text;
  return { wrapped, parsed: parseImageMarkdown(inner) };
}

/**
 * Writes `alt`/`src` into `block`'s image markdown within `source`,
 * preserving its position-fenced-div shell (if any) the same way
 * `readImageBlock` reads past it. Always clears any placeholder attribute
 * (SPEC A26): there is no `alt`/`src` pair for which keeping it would be
 * correct, since writing real `src` content is itself what clears
 * placeholder status.
 */
export function writeImageBlock(
  source: string,
  block: BlockAnchor,
  wrapped: boolean,
  alt: string,
  src: string,
): string {
  const nextInner = imageMarkdown(alt, src);
  const nextBlockText = wrapped
    ? wrapBlockText(source, block, nextInner)
    : nextInner;
  return replaceBlockText(source, block, nextBlockText);
}
