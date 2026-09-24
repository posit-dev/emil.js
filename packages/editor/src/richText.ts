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

/**
 * Convert a single rendered block element's `outerHTML` to Markdown. The
 * element's own tag (`h1`-`h6`, `p`, `ul`/`ol`, `blockquote`, `pre`) drives
 * the correct Markdown prefix/structure via Turndown's built-in rules --
 * callers don't need to reconstruct `#`/`-`/`>` markers themselves.
 */
export function elementToMarkdown(el: Element): string {
  return turndown.turndown(el.outerHTML).trim();
}
