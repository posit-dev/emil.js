/**
 * Core's parsed representation. Reuses the frontmatter types from the contract
 * and adds the structural types the emitter, serializer, editor, and AI skills
 * share (DESIGN 5.1).
 */
import type {
  DocumentConfig,
  ElementPosition,
  Mode,
  SlideConfig,
} from '@emiljs/contract';
import type { BlockAnchor } from './render.js';

export type { DocumentConfig, ElementPosition, Mode, SlideConfig };
export type { BlockAnchor };

/** A slide's resolved configuration: class + variant normalized to lists, cascade applied. */
export interface ResolvedSlideConfig {
  class: string[];
  variant: string[];
  background?: string;
  style?: Record<string, unknown>;
}

export interface Slide {
  /** Stable positional anchor, `s{n}` (contract SPEC A6). */
  id: string;
  /**
   * Opaque, editor-assigned identifier that survives reordering (contract SPEC
   * A15), read verbatim from `frontmatter.uid` if present. `undefined` until
   * an editor assigns one (e.g. `moveSlide`); never resolved from `defaults`.
   */
  uid?: string;
  config: ResolvedSlideConfig;
  /** The slide's raw Markdown body (kept verbatim for lossless write-back). */
  source: string;
  /** The per-slide frontmatter as authored, or null (for serialize). */
  frontmatter: Record<string, unknown> | null;
  /**
   * The slide body's top-level block anchors (contract SPEC A12), in source
   * order. Maps a `data-emiljs-anchor` in the emitted DOM back to a source
   * line range in `source`, for element-level editor write-back.
   */
  blocks: BlockAnchor[];
}

export interface Deck {
  frontmatter: DocumentConfig;
  slides: Slide[];
}

export interface EmitOptions {
  /** Render mode; defaults to `scroll` (the static baseline). */
  mode?: Mode;
  /** Trusted (false, default) passes raw HTML; sanitizing (true) applies an allowlist. */
  sanitize?: boolean;
}

export interface EmitResult {
  html: string;
}
