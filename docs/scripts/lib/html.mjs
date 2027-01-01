// Tiny helpers for the generated reference pages.

export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function codeSpans(md) {
  return String(md)
    .split(/(`[^`]*`)/)
    .map((part) =>
      part.startsWith('`') && part.endsWith('`') && part.length > 1
        ? `<code>${escapeHtml(part.slice(1, -1))}</code>`
        : escapeHtml(part),
    )
    .join('');
}

/**
 * Inline Markdown for a table cell: `code` spans become <code>, [text](href)
 * becomes a link (its text may hold code spans), and the rest is escaped. A
 * link's href may not contain spaces or parentheses.
 */
export function inline(md) {
  return String(md)
    .split(/(\[[^\]]+\]\([^)\s]+\))/)
    .map((part) => {
      const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
      // Raw HTML is not link-rewritten by Quarto 2, so point at the rendered page.
      return link
        ? `<a href="${escapeHtml(link[2].replace(/\.qmd(?=#|$)/, '.html'))}">${codeSpans(link[1])}</a>`
        : codeSpans(part);
    })
    .join('');
}

/** Wrap HTML in a raw block so pandoc passes it through untouched (no Markdown inside). */
export function rawHtml(html) {
  return '```{=html}\n' + html + '\n```';
}
