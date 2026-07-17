/**
 * Wraps the `.emiljs` fragment `@emiljs/core` emits into a full HTML document.
 * The CLI owns the document shell (head, stylesheet link/inline, runtime
 * script); core returns only the fragment.
 */
export interface DocumentOptions {
  /** The `.emiljs` fragment from `core.emit`. */
  fragment: string;
  lang: string;
  title: string;
  /** A stylesheet href to link, or the CSS text to inline. */
  css: { href: string } | { inline: string };
  /** A runtime script src to include (deck enhancement), or none. */
  runtimeSrc?: string;
  /** Extra markup injected at the end of `<head>`. */
  headExtra?: string;
}

export function renderDocument(opts: DocumentOptions): string {
  const style =
    'href' in opts.css
      ? `<link rel="stylesheet" href="${opts.css.href}">`
      : `<style>\n${opts.css.inline}\n</style>`;
  const runtime = opts.runtimeSrc
    ? `<script src="${opts.runtimeSrc}"></script>`
    : '';
  return `<!doctype html>
<html lang="${opts.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(opts.title)}</title>
<style>html, body { margin: 0; }</style>
${style}
${opts.headExtra ?? ''}
</head>
<body>
${opts.fragment}${runtime}
</body>
</html>
`;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
