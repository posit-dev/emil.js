/**
 * `parse` turns deck source into the structured `Deck` every front-end shares.
 * It runs the preparser, validates frontmatter against the contract schemas,
 * assigns stable ids, and resolves the structural document->slide config
 * cascade. Token *values* are not resolved here: that is the theme's job
 * (DESIGN 5.6). Markdown is rendered to HTML later, in `emit`.
 */
import type { DocumentConfig, SlideConfig } from '@emiljs/contract';
import { preparse } from './preparse.js';
import type { Deck, ResolvedSlideConfig, Slide } from './types.js';
import { assertValidDocument, assertValidSlide } from './validate.js';

/** Normalize a `class` value (comma/space string or list) to a token list. */
function normalizeClass(value: unknown): string[] {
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
  const classes = [...normalizeClass(d.class), ...normalizeClass(s.class)];
  return {
    class: [...new Set(classes)],
    variant: s.variant ?? d.variant,
    layout: s.layout ?? d.layout,
    background: s.background ?? d.background,
    tokens: d.tokens || s.tokens ? { ...d.tokens, ...s.tokens } : undefined,
  };
}

export function parse(src: string): Deck {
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
      frontmatter: raw.frontmatter,
    };
  });

  return { frontmatter: document, slides };
}
