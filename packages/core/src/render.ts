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
import { createRequire } from 'node:module';
import MarkdownIt from 'markdown-it';
import type { IOptions } from 'sanitize-html';
import type { Deck, Slide } from './types.js';

const md = new MarkdownIt('commonmark', { html: true });

// sanitize-html (a Node/CJS module) is loaded lazily, only when the sanitizing
// (untrusted) path is used, so the common trusted path never pulls it in.
type SanitizeFn = (html: string, opts: IOptions) => string;
let _sanitize: SanitizeFn | undefined;
function sanitize(html: string): string {
  if (!_sanitize) {
    _sanitize = createRequire(import.meta.url)('sanitize-html') as SanitizeFn;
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
    '*': ['class', 'id', 'data-fragment', 'data-fragment-index'],
    a: ['href', 'title'],
    img: ['src', 'alt', 'title'],
  },
  // Drop <script>/<style> content entirely rather than leaving the text behind.
  nonTextTags: ['script', 'style', 'textarea', 'noscript'],
};

/** Render a slide's Markdown body to a contract-content HTML string. */
export function renderMarkdown(source: string, doSanitize: boolean): string {
  const html = md.render(source);
  return doSanitize ? sanitize(html) : html;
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
