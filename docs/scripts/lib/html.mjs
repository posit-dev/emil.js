// Tiny helpers for the generated reference pages.

export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Inline Markdown for a table cell: `code` spans become <code>, the rest is escaped. */
export function inline(md) {
  return String(md)
    .split(/(`[^`]*`)/)
    .map((part) =>
      part.startsWith('`') && part.endsWith('`') && part.length > 1
        ? `<code>${escapeHtml(part.slice(1, -1))}</code>`
        : escapeHtml(part),
    )
    .join('');
}

/** Wrap HTML in a raw block so pandoc passes it through untouched (no Markdown inside). */
export function rawHtml(html) {
  return '```{=html}\n' + html + '\n```';
}
