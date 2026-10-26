/**
 * Block-type switching (issue #215): rewrite one text block's Markdown from
 * one type (paragraph, heading 1-6, blockquote) to another. It works on the
 * block's Markdown, not its DOM tag, so the result goes through the same
 * `replaceBlockText` write-back as any other edit.
 *
 * A trailing `{...}` attribute block (the alignment/font-size the toolbar
 * writes, or an author's own classes) is carried over to the new block. Lists
 * are deliberately not a target, and a list, code fence or table is returned
 * unchanged. A heading is single-line, so a block with several lines or
 * paragraphs is split into one heading per line, each keeping the attributes;
 * undo is the way back, the conversion is not meant to round-trip.
 */

export type BlockType =
  'paragraph' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'blockquote';

export const BLOCK_TYPES: readonly BlockType[] = [
  'paragraph',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
];

/**
 * Attribute the toolbar sets on the block being edited to ask for a type
 * change; `BlockTextEditor` applies it (`convertBlockType`) when it commits.
 */
export const BLOCK_TYPE_ATTR = 'data-emiljs-block-type';

/** Dispatched on the block right after `BLOCK_TYPE_ATTR` is set, so `BlockTextEditor` commits it at once and keeps editing the rewritten block. */
export const BLOCK_TYPE_EVENT = 'emiljs-block-type';

/** The `BlockType` for an element's tag name, or `null` for anything this does not convert (lists, code, tables, wrappers). */
export function blockTypeOfTag(tagName: string): BlockType | null {
  const tag = tagName.toLowerCase();
  if (tag === 'p') return 'paragraph';
  if (tag === 'blockquote') return 'blockquote';
  return /^h[1-6]$/.test(tag) ? (tag as BlockType) : null;
}

const ATTR_BLOCK = /\s*\{([^{}]*)\}\s*$/;
const HEADING_PREFIX = /^#{1,6}[ \t]+/;
const QUOTE_PREFIX = /^>[ \t]?/;
/** Markdown this does not convert: list items, fences, tables, fenced divs. */
const UNSUPPORTED = /^\s*([-*+]\s|\d+[.)]\s|```|~~~|\||:::)/;

/** Rewrite `markdown` (one paragraph, heading or blockquote) as `type`. */
export function convertBlockType(markdown: string, type: BlockType): string {
  const lines = markdown.replace(/\s+$/, '').split('\n');
  if (lines.some((line) => UNSUPPORTED.test(line.replace(QUOTE_PREFIX, ''))))
    return markdown;

  // Attributes sit on the last line; they apply to the whole block.
  const last = lines[lines.length - 1]!;
  const attrs = last.match(ATTR_BLOCK)?.[1]?.trim() ?? '';
  if (attrs) lines[lines.length - 1] = last.replace(ATTR_BLOCK, '');
  const withAttrs = (line: string): string =>
    attrs && line.trim() !== '' ? `${line} {${attrs}}` : line;

  // Bare text lines, with any existing heading or quote marker removed.
  const text = lines.map((line) =>
    line.replace(HEADING_PREFIX, '').replace(QUOTE_PREFIX, ''),
  );

  if (type === 'paragraph') {
    return withLastAttrs(text);
  }
  if (type === 'blockquote') {
    return withLastAttrs(text.map((line) => (line.trim() ? `> ${line}` : '>')));
  }

  const marker = '#'.repeat(Number(type.slice(1)));
  return text
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .map((line) => withAttrs(`${marker} ${line}`))
    .join('\n\n');

  function withLastAttrs(out: string[]): string {
    const copy = [...out];
    copy[copy.length - 1] = withAttrs(copy[copy.length - 1]!);
    return copy.join('\n');
  }
}
