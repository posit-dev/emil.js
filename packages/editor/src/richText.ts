/**
 * HTML -> Markdown conversion for rich, contentEditable-in-place text editing
 * (issue #57/#129): the user edits the *actual rendered* block element
 * directly (bold looks bold, links are clickable, no separate overlay field),
 * and this converts whatever HTML the browser produces back to this
 * project's Markdown dialect on commit.
 *
 * `@emiljs/core` renders with `MarkdownIt('commonmark', { html: true })` plus
 * `markdown-it-attrs`/`markdown-it-container` (fenced divs, issue #117) --
 * see `packages/core/src/render.ts`. Turndown's built-in rules cover the
 * CommonMark surface (headings, paragraphs, emphasis/strong, inline code,
 * links, images, blockquotes, ordered/unordered lists, code fences, `hr`)
 * fully; it has no notion of this project's fenced-div extension, so callers
 * must never feed it a fenced-div wrapper element itself (only its plain
 * content, or a single content child inside it) -- see `BlockTextEditor`'s
 * wrapper handling.
 *
 * GFM tables are also re-enabled on the render side (`render.ts`, `md.enable`)
 * but are not part of Turndown's CommonMark rule set and have no rule
 * registered by default, so a `<table>` fell through to Turndown's generic
 * block-element handling (each cell emitted as its own paragraph, losing all
 * structure). The `table` rule below fixes that. Column alignment is *not*
 * carried by this project as `:---`/`---:` separator syntax on the DOM side --
 * markdown-it bakes it into a `text-align` inline style on each `<th>`/`<td>`
 * at render time (`render.ts`'s sanitizer allow-lists exactly that), so the
 * rule reads alignment back off that style rather than off any table-specific
 * plugin's own representation (which is why `turndown-plugin-gfm` alone
 * wouldn't be enough here).
 */
import TurndownService from 'turndown';

const turndown = new TurndownService({
  headingStyle: 'atx',
  bulletListMarker: '-',
  codeBlockStyle: 'fenced',
});

function cellAlignmentMarker(cell: HTMLTableCellElement): string {
  switch (cell.style.textAlign) {
    case 'center':
      return ':---:';
    case 'right':
      return '---:';
    default:
      return ':---';
  }
}

function cellMarkdown(cell: HTMLTableCellElement): string {
  return turndown
    .turndown(cell.innerHTML)
    .replace(/\|/g, '\\|')
    .replace(/\s*\n+\s*/g, ' ')
    .trim();
}

function rowMarkdown(row: HTMLTableRowElement): string {
  return `| ${Array.from(row.cells).map(cellMarkdown).join(' | ')} |`;
}

// `document.execCommand('strikeThrough')` (used by the contextual text
// toolbar's Strikethrough button) doesn't produce a fixed tag across
// browsers/engines (`<strike>`, `<s>`, and a `<del>` retag on the render side
// -- `@emiljs/core`'s `retagStrikethrough` -- are all in play), so this
// matches all three rather than relying on one.
turndown.addRule('strikethrough', {
  // `<strike>` is obsolete HTML, absent from TypeScript's `HTMLElementTagNameMap`
  // (Turndown's `filter` array type), hence the cast.
  filter: ['del', 's', 'strike'] as unknown as (keyof HTMLElementTagNameMap)[],
  replacement(content) {
    return `~~${content}~~`;
  },
});

// `@emiljs/core` renders `H~2~O`/`mc^2^` (markdown-it-sub/-sup) to
// `<sub>`/`<sup>` (render.ts). Without rules here, Turndown's
// `defaultReplacement` for an unregistered inline node returns its bare text
// content, silently dropping the subscript/superscript markup on an
// edit-mode round-trip (issue #261).
turndown.addRule('subscript', {
  filter: 'sub',
  replacement(content) {
    return `~${content}~`;
  },
});
turndown.addRule('superscript', {
  filter: 'sup',
  replacement(content) {
    return `^${content}^`;
  },
});

// Inline text styling (underline, color, highlight; SPEC A43, issue #214) is a
// styled `<span>`, written back as Pandoc's bracketed span
// `[text]{style="..."}`. `class` and `id` go along so a span authored with
// them survives an edit. A span carrying none of the three is plain text.
turndown.addRule('styledSpan', {
  filter(node) {
    return node.nodeName === 'SPAN' && spanAttributes(node).length > 0;
  },
  replacement(content, node) {
    if (content.trim() === '') return content;
    return `[${content}]{${spanAttributes(node as HTMLElement).join(' ')}}`;
  },
});

// Browsers' own Cmd+U in a contentEditable produces `<u>`, which the render
// side has no tag for: it is the same thing as the underline style span.
turndown.addRule('underline', {
  filter: 'u',
  replacement(content) {
    return content.trim() === ''
      ? content
      : `[${content}]{style="text-decoration: underline"}`;
  },
});

/** The `{...}` attribute tokens for a span: `#id`, `.class`es, then `style="..."`. */
function spanAttributes(node: HTMLElement): string[] {
  const attributes: string[] = [];
  const id = node.getAttribute('id')?.trim();
  if (id && !/\s/.test(id)) attributes.push(`#${id}`);
  for (const name of node.getAttribute('class')?.split(/\s+/) ?? []) {
    if (name) attributes.push(`.${name}`);
  }
  // Double quotes would end the attribute value; CSS reads `'` the same.
  const style = node.getAttribute('style')?.trim().replace(/"/g, "'");
  if (style) attributes.push(`style="${style}"`);
  return attributes;
}

/** A trailing `{...}` Markdown attribute block on a line, captured without the braces (mirrors `blocks.ts`'s identical regex). */
const ATTR_BLOCK = /\{([^{}]*)\}\s*$/;

/**
 * Append (or merge into an existing trailing `{...}`) a `markdown-it-attrs`
 * attribute on a Markdown block's own last line -- the syntax that plugin
 * actually supports (`paragraph {data-toggle=modal}`, per its README), not a
 * separate line after the block.
 */
function appendBlockAttr(markdown: string, attr: string): string {
  const lines = markdown.split('\n');
  const lastIndex = lines.length - 1;
  const last = lines[lastIndex]!;
  const match = last.match(ATTR_BLOCK);
  lines[lastIndex] = match
    ? `${last.slice(0, match.index)}{${match[1]} ${attr}}`
    : `${last} {${attr}}`;
  return lines.join('\n');
}

turndown.addRule('table', {
  filter: 'table',
  replacement(_content, node) {
    const rows = Array.from((node as HTMLTableElement).rows);
    if (rows.length === 0) return '';
    const [headerRow, ...bodyRows] = rows;
    const alignmentRow = `| ${Array.from(headerRow!.cells)
      .map(cellAlignmentMarker)
      .join(' | ')} |`;
    const lines = [
      rowMarkdown(headerRow!),
      alignmentRow,
      ...bodyRows.map(rowMarkdown),
    ];
    return `\n\n${lines.join('\n')}\n\n`;
  },
});

/** Tags whose single trailing-line `{...}` attribute (per markdown-it-attrs) reliably applies to the *whole* block -- a list/code-block's own attrs mechanism is more involved and not supported by the alignment toolbar button yet. */
const ALIGNABLE_TAGS = new Set([
  'P',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'BLOCKQUOTE',
]);

/** Whether `el`'s tag is one the contextual text-formatting toolbar's alignment buttons support (see `ALIGNABLE_TAGS`). */
export function isAlignableElement(el: Element): boolean {
  return ALIGNABLE_TAGS.has(el.tagName);
}

/**
 * A block font size `elementToMarkdown` carries across: a single-digit `em`
 * multiple of the theme's own size (the same shape `@emiljs/core`'s sanitizer
 * allow-lists), never an absolute unit.
 */
const FONT_SIZE = /^\d(\.\d+)?em$/;

/**
 * Convert a single rendered block element's `outerHTML` to Markdown. The
 * element's own tag (`h1`-`h6`, `p`, `ul`/`ol`, `blockquote`, `pre`) drives
 * the correct Markdown prefix/structure via Turndown's built-in rules --
 * callers don't need to reconstruct `#`/`-`/`>` markers themselves.
 *
 * An inline `text-align` set directly on `el` (the contextual text
 * toolbar's alignment buttons set this on the editable root itself, not on a
 * text range -- there's no Markdown-native way to align a range) is carried
 * across as a `markdown-it-attrs` `style="text-align: …"` attribute on the
 * block's own last line, the one shape `@emiljs/core`'s sanitizer allow-lists
 * for these tags.
 */
export function elementToMarkdown(el: Element): string {
  const markdown = turndown.turndown(el.outerHTML).trim();
  if (!ALIGNABLE_TAGS.has(el.tagName)) return markdown;
  const { textAlign, fontSize } = (el as HTMLElement).style ?? {};
  const declarations: string[] = [];
  if (textAlign === 'left' || textAlign === 'center' || textAlign === 'right') {
    declarations.push(`text-align: ${textAlign}`);
  }
  if (fontSize && FONT_SIZE.test(fontSize)) {
    declarations.push(`font-size: ${fontSize}`);
  }
  return declarations.length > 0
    ? appendBlockAttr(markdown, `style="${declarations.join('; ')}"`)
    : markdown;
}
