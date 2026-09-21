/**
 * Shared, framework-neutral rendering primitives: the single source of truth
 * for how a parsed `Deck`/`Slide` maps onto the contract DOM's content and
 * attributes. Both the string emitter (`emit.ts`) and the React renderer
 * (`@emiljs/react`) consume these so the two renderers cannot drift (DESIGN
 * 5.5). This module is DOM-free and produces structured data, not markup: each
 * renderer turns it into strings or JSX in its own idiom.
 *
 * Markdown rendering (markdown-it + optional sanitize) lives here too, so there
 * is exactly one CommonMark implementation across renderers rather than reveal's
 * reimplemented-marked drift (RESEARCH; react.md §3).
 */
import * as nodeModule from 'node:module';
import MarkdownIt from 'markdown-it';
import type Token from 'markdown-it/lib/token.mjs';
import type { IOptions } from 'sanitize-html';
import type { Deck, Slide } from './types.js';

const md = new MarkdownIt('commonmark', { html: true });

// sanitize-html (a Node/CJS module) is loaded lazily, only when the sanitizing
// (untrusted) path is used, so the common trusted path never pulls it in. The
// `node:module` import above is a namespace import, not `{ createRequire }`:
// browser bundlers (Vite, webpack) externalize Node builtins as a stub that
// throws on property access, and a named import gets destructured eagerly at
// module-load time by their CJS interop, defeating the laziness and breaking
// module load entirely for any client-side consumer (e.g. @emiljs/react in a
// browser app) even when sanitize() is never called. Reading the property off
// the namespace object defers the access to inside this function, so it's
// only ever touched on the sanitizing path, matching the comment above.
type SanitizeFn = (html: string, opts: IOptions) => string;
let _sanitize: SanitizeFn | undefined;
function sanitize(html: string): string {
  if (!_sanitize) {
    _sanitize = nodeModule.createRequire(import.meta.url)(
      'sanitize-html',
    ) as SanitizeFn;
  }
  return _sanitize(html, SANITIZE_OPTIONS);
}

const SANITIZE_OPTIONS: IOptions = {
  allowedTags: [
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'p',
    'blockquote',
    'ul',
    'ol',
    'li',
    'hr',
    'pre',
    'code',
    'em',
    'strong',
    'del',
    'a',
    'img',
    'table',
    'thead',
    'tbody',
    'tr',
    'th',
    'td',
    'span',
    'br',
  ],
  allowedAttributes: {
    '*': [
      'class',
      'id',
      'data-fragment',
      'data-fragment-index',
      'data-emiljs-anchor',
    ],
    a: ['href', 'title'],
    img: ['src', 'alt', 'title'],
  },
  // Drop <script>/<style> content entirely rather than leaving the text behind.
  nonTextTags: ['script', 'style', 'textarea', 'noscript'],
};

/** A slide's top-level block, anchored by source line range (contract SPEC A12). */
export interface BlockAnchor {
  /** Positional, slide-scoped id (`b0`, `b1`, …), in source order. */
  anchor: string;
  /** 0-based, inclusive-exclusive source line range within the slide body. */
  startLine: number;
  endLine: number;
}

/**
 * Tag each top-level block token with `data-emiljs-anchor` (SPEC A12) and
 * return the anchor/line-range map, so the DOM (via the attribute) and the
 * parsed model (via this return value) agree on the same positional ids.
 * "Top-level" is markdown-it's `level === 0`: a block directly inside the
 * slide body, not nested in a list/blockquote/table.
 */
function attachBlockAnchors(tokens: Token[]): BlockAnchor[] {
  const blocks: BlockAnchor[] = [];
  for (const token of tokens) {
    // Raw HTML blocks (the DESIGN §5.7 trust-boundary escape hatch) render
    // their content verbatim, with no element to attach an attribute to.
    if (token.type === 'html_block') continue;
    if (token.level === 0 && token.nesting !== -1 && token.map) {
      const anchor = `b${blocks.length}`;
      token.attrSet('data-emiljs-anchor', anchor);
      blocks.push({ anchor, startLine: token.map[0], endLine: token.map[1] });
    }
  }
  return blocks;
}

/** Render a slide's Markdown body to a contract-content HTML string. */
export function renderMarkdown(source: string, doSanitize: boolean): string {
  const tokens = md.parse(source, {});
  attachBlockAnchors(tokens);
  const html = md.renderer.render(tokens, md.options, {});
  return doSanitize ? sanitize(html) : html;
}

/** The block anchor/line-range map for a slide body (contract SPEC A12). */
export function blockAnchors(source: string): BlockAnchor[] {
  return attachBlockAnchors(md.parse(source, {}));
}

/** One inline custom-property declaration as an ordered [property, value] pair. */
export type StyleEntry = readonly [property: string, value: string];

/**
 * Token overrides authored under the `style:` key become `--emiljs-<name>`
 * custom-property declarations (the cascade substrate, DESIGN 5.6). The theme,
 * not core, supplies each property's meaning.
 */
function tokenEntries(
  style: Record<string, unknown> | undefined,
): StyleEntry[] {
  if (!style) return [];
  return Object.entries(style).map(
    ([key, value]) => [`--emiljs-${key}`, String(value)] as StyleEntry,
  );
}

/**
 * A slide's inline style declarations, in contract order: the per-slide
 * background (`--slide-bg`, SPEC A3) first, then `style:` token overrides.
 */
export function slideStyleEntries(slide: Slide): StyleEntry[] {
  const entries: StyleEntry[] = [];
  if (slide.config.background) {
    entries.push(['--slide-bg', slide.config.background]);
  }
  entries.push(...tokenEntries(slide.config.style));
  return entries;
}

/**
 * Document-scope inline style declarations on the container: canvas `aspect`
 * (as `--emiljs-aspect`) first, then document-scope `style:` token overrides
 * (the top of the cascade, DESIGN 5.6).
 */
export function containerStyleEntries(deck: Deck): StyleEntry[] {
  const entries: StyleEntry[] = [];
  if (deck.frontmatter.aspect != null) {
    entries.push(['--emiljs-aspect', String(deck.frontmatter.aspect)]);
  }
  entries.push(...tokenEntries(deck.frontmatter.style));
  return entries;
}

/** The full class list for a slide's `<section>` (the base `slide` class first). */
export function slideClasses(slide: Slide): string[] {
  return ['slide', ...slide.config.class];
}

/** The space-separated `data-variant` value, or null when the slide has none. */
export function slideVariant(slide: Slide): string | null {
  return slide.config.variant.length ? slide.config.variant.join(' ') : null;
}

/** The `aria-label` for a slide at a 0-based index within a deck of `total`. */
export function slideAriaLabel(index: number, total: number): string {
  return `Slide ${index + 1} of ${total}`;
}
