/**
 * `emit` renders a parsed `Deck` to the minimal contract DOM (contract SPEC),
 * string-based and DOM-free so it runs in Node, the browser, and the Quarto
 * bundle. The same tree serves all three modes; the mode is a single attribute
 * on the container (SPEC A10).
 *
 * Structural mapping (which attributes/styles/content a slide produces) lives in
 * `render.ts`, shared with the React renderer so the two cannot drift (DESIGN
 * 5.5). This module owns only the string serialization of that structure.
 */
import {
  containerStyleEntries,
  isDefaultCurrentSlide,
  renderMarkdown,
  slideAriaLabel,
  slideClasses,
  slideStyleEntries,
  slideVariant,
  type StyleEntry,
} from './render.js';
import type { Deck, EmitOptions, EmitResult, Slide } from './types.js';

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

/** Build a `style="..."` attribute from declarations, or "" when there are none. */
function styleAttr(entries: StyleEntry[]): string {
  if (!entries.length) return '';
  const decls = entries
    .map(([prop, value]) => `${escapeAttr(prop)}: ${escapeAttr(value)}`)
    .join('; ');
  return ` style="${decls}"`;
}

function emitSlide(
  slide: Slide,
  index: number,
  total: number,
  sanitize: boolean,
): string {
  const classes = slideClasses(slide).join(' ');
  const attrs = [`class="${classes}"`, `id="${slide.id}"`];
  if (isDefaultCurrentSlide(index)) attrs.push('data-emiljs-current');
  const variant = slideVariant(slide);
  if (variant) {
    attrs.push(`data-variant="${escapeAttr(variant)}"`);
  }
  // Per-slide `lang`/`dir` (issue #88) override the deck-level container
  // values; omitted when unset so the attribute inherits from the container
  // rather than forcing a default.
  if (slide.config.lang) {
    attrs.push(`lang="${escapeAttr(slide.config.lang)}"`);
  }
  if (slide.config.dir) {
    attrs.push(`dir="${slide.config.dir}"`);
  }
  // The per-slide background (--slide-bg, SPEC A3) and `style:` token overrides
  // (--emiljs-*) share one inline style attribute; background comes first.
  const slideStyle = styleAttr(slideStyleEntries(slide));
  if (slideStyle) attrs.push(slideStyle.trimStart());
  attrs.push('aria-roledescription="slide"');
  attrs.push(`aria-label="${slideAriaLabel(index, total)}"`);

  const content = renderMarkdown(slide.source, sanitize, variant);
  // `.emiljs-surface` is the one generated (non-authored) element inside a
  // slide, carrying the authored content at the fixed basis so it can be
  // geometrically `transform: scale`'d as a unit (base.css; SPEC A9 permits
  // this one surface, parallel to the A7 live region) -- see base.css's
  // comment for why this can't be `.slide` itself.
  return `<section ${attrs.join(' ')}>\n<div class="emiljs-surface">\n${content}</div>\n</section>`;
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
  const containerStyle = styleAttr(containerStyleEntries(deck));

  const html =
    `<div class="emiljs" data-mode="${mode}" lang="${escapeAttr(lang)}" dir="${dir}" tabindex="0"${containerStyle}>\n` +
    `<div class="emiljs-live" aria-live="polite" aria-atomic="true"></div>\n` +
    `${slides}\n` +
    `</div>\n`;

  return { html };
}
