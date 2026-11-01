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
  IFRAME_SANDBOX,
  backgroundMedia,
  containerStyleEntries,
  footerContent,
  isDefaultCurrentSlide,
  logoContent,
  renderDefaults,
  renderMarkdown,
  slideAriaLabel,
  slideClasses,
  slideStyleEntries,
  slideVariant,
  type RenderDefaults,
  type MarkdownHooks,
  type StyleEntry,
} from './render.js';
import type { ExtensionRegistry } from './extensions.js';
import type { Deck, EmitOptions, EmitResult, Slide } from './types.js';

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

/** Escape text-node content (footer/date, SPEC A24): unlike `escapeAttr`, also neutralizes `<`/`>` so trusted frontmatter text can't open a tag. */
function escapeText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Build a `style="..."` attribute from declarations, or "" when there are none. */
function styleAttr(entries: StyleEntry[]): string {
  if (!entries.length) return '';
  const decls = entries
    .map(([prop, value]) => `${escapeAttr(prop)}: ${escapeAttr(value)}`)
    .join('; ');
  return ` style="${decls}"`;
}

/** Build the `.emiljs-footer` markup (SPEC A24), or "" when no footer/date/slide-number is active. */
function footerMarkup(content: ReturnType<typeof footerContent>): string {
  if (!content) return '';
  const spans: string[] = [];
  if (content.text != null) {
    spans.push(
      `<span class="emiljs-footer-text">${escapeText(content.text)}</span>`,
    );
  }
  if (content.date != null) {
    spans.push(
      `<span class="emiljs-footer-date">${escapeText(content.date)}</span>`,
    );
  }
  if (content.number != null) {
    spans.push(
      `<span class="emiljs-slide-number">${escapeText(content.number)}</span>`,
    );
  }
  return `\n<div class="emiljs-footer">\n${spans.join('\n')}\n</div>`;
}

/**
 * Build the `img.emiljs-logo` markup (SPEC A30), or "" when no logo is
 * active. `fetchpriority="low"` is always set: a logo is decorative chrome
 * that shouldn't compete with slide content for bandwidth priority, and (as
 * a side effect) it's also what keeps `@emiljs/react`'s SSR output from
 * drifting from this string emitter's — React 19 auto-inserts a `<link
 * rel="preload">` ahead of the container for any literal `<img>` it renders,
 * unless `fetchPriority` is `"low"` (or `loading` is `"lazy"`).
 */
function logoMarkup(content: ReturnType<typeof logoContent>): string {
  if (!content) return '';
  return `\n<img class="emiljs-logo" src="${escapeAttr(content.src)}" alt="${escapeAttr(content.alt)}" fetchpriority="low">`;
}

/**
 * Build the `div.emiljs-bg` background media layer (SPEC A37), or "" when the
 * slide has no `background-video`/`background-iframe`. Always decorative
 * (`aria-hidden`, out of the tab order); the iframe gets the same forced
 * `sandbox` as an authored one (SPEC A21).
 */
function backgroundMarkup(media: ReturnType<typeof backgroundMedia>): string {
  if (!media) return '';
  const src = escapeAttr(media.src);
  const inner =
    media.kind === 'video'
      ? `<video src="${src}" autoplay muted loop playsinline tabindex="-1"></video>`
      : `<iframe src="${src}" title="" sandbox="${IFRAME_SANDBOX}" tabindex="-1"></iframe>`;
  return `\n<div class="emiljs-bg" aria-hidden="true">\n${inner}\n</div>`;
}

function emitSlide(
  slide: Slide,
  index: number,
  total: number,
  sanitize: boolean,
  deckLang: string,
  hooks?: MarkdownHooks,
  callouts?: RenderDefaults,
  extensions?: ExtensionRegistry,
): string {
  const classes = slideClasses(slide).join(' ');
  const attrs = [`class="${classes}"`, `id="${slide.id}"`];
  if (isDefaultCurrentSlide(index)) attrs.push('data-emiljs-current');
  const variant = slideVariant(slide);
  if (variant) {
    attrs.push(`data-variant="${escapeAttr(variant)}"`);
  }
  if (slide.config.hidden) attrs.push('data-emiljs-hidden="true"');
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

  const content = renderMarkdown(
    slide.source,
    sanitize,
    variant,
    hooks,
    callouts,
    extensions,
  );
  // `.emiljs-surface` is the one generated (non-authored) element inside a
  // slide, carrying the authored content at the fixed basis so it can be
  // geometrically `transform: scale`'d as a unit (base.css; SPEC A9 permits
  // this one surface, parallel to the A7 live region) -- see base.css's
  // comment for why this can't be `.slide` itself.
  // `.emiljs-footer` (SPEC A24) and `img.emiljs-logo` (SPEC A30) are siblings
  // of the surface, not nested in it: footer/date/slide-number and logo chrome
  // are real-pixel slide furniture, not `transform: scale`'d authored content.
  // Fixed order (footer, then logo) so output is deterministic when both are
  // active on the same slide.
  const footer = footerMarkup(
    footerContent(slide, index, total, slide.config.lang ?? deckLang),
  );
  const logo = logoMarkup(logoContent(slide));
  const bg = backgroundMarkup(backgroundMedia(slide));
  return `<section ${attrs.join(' ')}>${bg}\n<div class="emiljs-surface">\n${content}</div>${footer}${logo}\n</section>`;
}

export function emit(deck: Deck, options: EmitOptions = {}): EmitResult {
  const mode = options.mode ?? 'scroll';
  const sanitize = options.sanitize ?? false;
  const lang = deck.frontmatter.lang ?? 'en';
  const dir = deck.frontmatter.dir ?? 'ltr';

  const callouts = renderDefaults(deck.frontmatter);

  const total = deck.slides.length;
  const slides = deck.slides
    .map((slide, i) =>
      emitSlide(
        slide,
        i,
        total,
        sanitize,
        lang,
        options.hooks,
        callouts,
        options.extensions,
      ),
    )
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
