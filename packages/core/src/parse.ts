/**
 * `parse` turns deck source into the structured `Deck` every front-end shares.
 * It runs the preparser, validates frontmatter against the contract schemas,
 * assigns stable ids, and resolves the structural document->slide config
 * cascade. Token *values* are not resolved here: that is the theme's job
 * (DESIGN 5.6). Markdown is rendered to HTML later, in `emit`.
 */
import type { DocumentConfig, SlideConfig } from '@emiljs/contract';
import type { ExtensionRegistry } from './extensions.js';
import { preparse } from './preparse.js';
import { blockAnchors } from './render.js';
import type { Deck, ResolvedSlideConfig, Slide } from './types.js';
import { assertValidDocument, assertValidSlide } from './validate.js';

/** Normalize a token-list value (comma/space string or list) to a token list. Used for `class` and `variant`. */
function normalizeTokens(value: unknown): string[] {
  if (value == null) return [];
  if (Array.isArray(value)) return value.map(String).flatMap(splitTokens);
  return splitTokens(String(value));
}

function splitTokens(s: string): string[] {
  return s
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

/** Apply the document `defaults` cascade under a slide's own config. */
function resolveConfig(
  slide: SlideConfig | null,
  defaults: SlideConfig | undefined,
): ResolvedSlideConfig {
  const d = defaults ?? {};
  const s = slide ?? {};
  const classes = [...normalizeTokens(d.class), ...normalizeTokens(s.class)];
  const variants = [
    ...normalizeTokens(d.variant),
    ...normalizeTokens(s.variant),
  ];
  return {
    class: [...new Set(classes)],
    variant: [...new Set(variants)],
    background: s.background ?? d.background,
    backgroundPosition: s['background-position'] ?? d['background-position'],
    backgroundSize: s['background-size'] ?? d['background-size'],
    // A slide's own video/iframe replaces a cascaded one of either kind (the
    // two are mutually exclusive, SPEC A37).
    ...(s['background-video'] || s['background-iframe']
      ? {
          backgroundVideo: s['background-video'],
          backgroundIframe: s['background-iframe'],
        }
      : {
          backgroundVideo: d['background-video'],
          backgroundIframe: d['background-iframe'],
        }),
    style: d.style || s.style ? { ...d.style, ...s.style } : undefined,
    lang: s.lang ?? d.lang,
    dir: s.dir ?? d.dir,
    writingMode: s['writing-mode'] ?? d['writing-mode'],
    footer: s.footer ?? d.footer,
    date: s.date ?? d.date,
    slideNumber: s['slide-number'] ?? d['slide-number'],
    logo: s.logo ?? d.logo,
    logoAlt: s['logo-alt'] ?? d['logo-alt'],
    // Per-slide only (issue #173, SPEC A33): never cascades from `defaults`.
    hidden: s.hidden,
  };
}

export function parse(src: string, extensions?: ExtensionRegistry): Deck {
  const pre = preparse(src);

  const document: DocumentConfig = pre.document ?? {};
  assertValidDocument(document as Record<string, unknown>);

  const slides: Slide[] = pre.slides.map((raw, i): Slide => {
    if (raw.frontmatter) assertValidSlide(raw.frontmatter, i);
    const config = resolveConfig(
      raw.frontmatter as SlideConfig | null,
      document.defaults,
    );
    return {
      id: `s${i + 1}`,
      config,
      source: raw.body,
      line: raw.line,
      frontmatter: raw.frontmatter,
      blocks: blockAnchors(raw.body, extensions),
    };
  });

  return { frontmatter: document, slides };
}
