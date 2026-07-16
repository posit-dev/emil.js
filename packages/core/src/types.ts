/**
 * Core's parsed representation. Reuses the frontmatter types from the contract
 * and adds the structural types the emitter, serializer, editor, and AI skills
 * share (DESIGN 5.1).
 */
import type { DocumentConfig, Mode, SlideConfig } from '@emiljs/contract';

export type { DocumentConfig, Mode, SlideConfig };

/** A slide's resolved configuration: class normalized to a list, cascade applied. */
export interface ResolvedSlideConfig {
  class: string[];
  variant?: string;
  layout?: string;
  background?: string;
  tokens?: Record<string, unknown>;
}

export interface Slide {
  /** Stable positional anchor, `s{n}` (contract SPEC A6). */
  id: string;
  config: ResolvedSlideConfig;
  /** The slide's raw Markdown body (kept verbatim for lossless write-back). */
  source: string;
  /** The per-slide frontmatter as authored, or null (for serialize). */
  frontmatter: Record<string, unknown> | null;
}

export interface Deck {
  frontmatter: DocumentConfig;
  slides: Slide[];
}

export interface EmitOptions {
  /** Render mode; defaults to `scroll` (the no-JS baseline). */
  mode?: Mode;
  /** Trusted (false, default) passes raw HTML; sanitizing (true) applies an allowlist. */
  sanitize?: boolean;
}

export interface EmitResult {
  html: string;
}
