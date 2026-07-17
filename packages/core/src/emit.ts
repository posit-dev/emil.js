/**
 * `emit` renders a parsed `Deck` to the minimal contract DOM (contract SPEC),
 * string-based and DOM-free so it runs in Node, the browser, and the Quarto
 * bundle. Author Markdown is rendered with markdown-it (CommonMark preset, raw
 * HTML passthrough). The same tree serves all three modes; the mode is a single
 * attribute on the container (SPEC A10).
 *
 * Two modes of trust (DESIGN 5.7): trusted (default) passes raw HTML through;
 * sanitizing applies an allowlist to the rendered content.
 */
import { createRequire } from 'node:module';
import MarkdownIt from 'markdown-it';
import type { IOptions } from 'sanitize-html';
import type { Deck, EmitOptions, EmitResult, Slide } from './types.js';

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

function renderContent(source: string, doSanitize: boolean): string {
  const html = md.render(source);
  return doSanitize ? sanitize(html) : html;
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

function emitSlide(
  slide: Slide,
  index: number,
  total: number,
  sanitize: boolean,
): string {
  const classes = ['slide', ...slide.config.class].join(' ');
  const attrs = [`class="${classes}"`, `id="${slide.id}"`];
  if (slide.config.variant) {
    attrs.push(`data-variant="${escapeAttr(slide.config.variant)}"`);
  }
  if (slide.config.background) {
    attrs.push(`style="--slide-bg: ${escapeAttr(slide.config.background)}"`);
  }
  attrs.push('aria-roledescription="slide"');
  attrs.push(`aria-label="Slide ${index + 1} of ${total}"`);

  const content = renderContent(slide.source, sanitize);
  return `<section ${attrs.join(' ')}>\n${content}</section>`;
}

export function emit(deck: Deck, options: EmitOptions = {}): EmitResult {
  const mode = options.mode ?? 'scroll';
  const sanitize = options.sanitize ?? false;
  const lang = deck.frontmatter.lang ?? 'en';
  const dir = deck.frontmatter.dir ?? 'ltr';

  const total = deck.slides.length;
  const slides = deck.slides
    .map((slide, i) => emitSlide(slide, i, total, sanitize))
    .join('\n');

  const html =
    `<div class="emiljs" data-mode="${mode}" lang="${escapeAttr(lang)}" dir="${dir}" tabindex="0">\n` +
    `<div class="emiljs-live" aria-live="polite" aria-atomic="true"></div>\n` +
    `${slides}\n` +
    `</div>\n`;

  return { html };
}
