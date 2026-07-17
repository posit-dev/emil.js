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

/**
 * Token overrides authored under the `style:` key become `--emiljs-<name>`
 * custom-property declarations (the cascade substrate, DESIGN 5.6). A YAML key
 * `header-color` maps to `--emiljs-header-color`; the theme, not core, supplies
 * the property's meaning. Dotted element-scoped keys (`h2.color`) flatten to the
 * canonical hyphenated property (`--emiljs-h2-color`) — the one spelling the
 * theme's `var()` fallback chains read, keeping the 1:1 registry honest.
 */
function tokenDecls(style: Record<string, unknown> | undefined): string[] {
  if (!style) return [];
  return Object.entries(style).map(
    ([key, value]) =>
      `--emiljs-${escapeAttr(key.replaceAll('.', '-'))}: ${escapeAttr(String(value))}`,
  );
}

/** Build a `style="..."` attribute from declarations, or "" when there are none. */
function styleAttr(decls: string[]): string {
  return decls.length ? ` style="${decls.join('; ')}"` : '';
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
  // The per-slide background (--slide-bg, SPEC A3) and `style:` token overrides
  // (--emiljs-*) share one inline style attribute; background comes first.
  const slideDecls: string[] = [];
  if (slide.config.background) {
    slideDecls.push(`--slide-bg: ${escapeAttr(slide.config.background)}`);
  }
  slideDecls.push(...tokenDecls(slide.config.style));
  const slideStyle = styleAttr(slideDecls);
  if (slideStyle) attrs.push(slideStyle.trimStart());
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

  // Document-scope canvas aspect + `style:` token overrides land on the
  // container as --emiljs-* declarations (the top of the cascade, DESIGN 5.6).
  const containerDecls: string[] = [];
  if (deck.frontmatter.aspect != null) {
    containerDecls.push(
      `--emiljs-aspect: ${escapeAttr(String(deck.frontmatter.aspect))}`,
    );
  }
  containerDecls.push(...tokenDecls(deck.frontmatter.style));
  const containerStyle = styleAttr(containerDecls);

  const html =
    `<div class="emiljs" data-mode="${mode}" lang="${escapeAttr(lang)}" dir="${dir}" tabindex="0"${containerStyle}>\n` +
    `<div class="emiljs-live" aria-live="polite" aria-atomic="true"></div>\n` +
    `${slides}\n` +
    `</div>\n`;

  return { html };
}
