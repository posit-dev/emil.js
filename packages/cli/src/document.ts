import { inlineScriptTag } from './extension-runtime.js';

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
  /**
   * The document stylesheets, in cascade order (later wins). Each is a
   * stylesheet href to link or CSS text to inline. A single source may be
   * passed directly. Theme CSS follows `base.css` so it overrides.
   */
  css: CssSource | CssSource[];
  /** A runtime script src to include (deck enhancement), or none. */
  runtimeSrc?: string;
  /** The runtime bundle body inlined as `<script>` (self-contained builds). */
  runtimeInline?: string;
  /**
   * Extension runtime halves, written before the runtime so each is registered
   * when it starts: scripts to link (`src`) or classic-script text to inline.
   */
  extensionSrcs?: string[];
  extensionInline?: string[];
  /** Runtime options (from frontmatter) emitted as a page-level global. */
  runtimeOptions?: Record<string, unknown>;
  /** Extra markup injected at the end of `<head>`. */
  headExtra?: string;
}

/** A stylesheet href to link, or CSS text to inline. */
export type CssSource = { href: string } | { inline: string };

function renderCss(source: CssSource): string {
  return 'href' in source
    ? `<link rel="stylesheet" href="${source.href}">`
    : `<style>\n${source.inline}\n</style>`;
}

export function renderDocument(opts: DocumentOptions): string {
  const sources = Array.isArray(opts.css) ? opts.css : [opts.css];
  const style = sources.map(renderCss).join('\n');
  const hasRuntime = Boolean(opts.runtimeSrc || opts.runtimeInline);
  const optionsScript =
    hasRuntime && opts.runtimeOptions
      ? `<script>window.__EMILJS_OPTIONS__ = ${JSON.stringify(
          opts.runtimeOptions,
        ).replace(/</g, '\\u003c')}</script>`
      : '';
  // Extension scripts only make sense where the runtime runs (deck mode).
  const extensionScripts = hasRuntime
    ? [
        ...(opts.extensionSrcs ?? []).map(
          (src) => `<script src="${src}"></script>`,
        ),
        ...(opts.extensionInline ?? []).map(inlineScriptTag),
      ].join('')
    : '';
  const runtime = opts.runtimeInline
    ? // Guard against a `</script>` in the bundle terminating the tag early.
      `${optionsScript}${extensionScripts}${inlineScriptTag(opts.runtimeInline)}`
    : opts.runtimeSrc
      ? `${optionsScript}${extensionScripts}<script src="${opts.runtimeSrc}"></script>`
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
