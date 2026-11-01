/**
 * Core's parsed representation. Reuses the frontmatter types from the contract
 * and adds the structural types the emitter, serializer, editor, and AI skills
 * share (DESIGN 5.1).
 */
import type {
  Dir,
  DocumentConfig,
  ElementPosition,
  FontDeclaration,
  FontDisplay,
  Mode,
  SlideConfig,
  WritingMode,
} from '@emiljs/contract';
import type { ExtensionRegistry } from './extensions.js';
import type { BlockAnchor, MarkdownHooks } from './render.js';

export type {
  Dir,
  DocumentConfig,
  ElementPosition,
  FontDeclaration,
  FontDisplay,
  Mode,
  SlideConfig,
  WritingMode,
};
export type { BlockAnchor };

/** A slide's resolved configuration: class + variant normalized to lists, cascade applied. */
export interface ResolvedSlideConfig {
  class: string[];
  variant: string[];
  background?: string;
  backgroundPosition?: string;
  backgroundSize?: string;
  backgroundVideo?: string;
  backgroundIframe?: string;
  style?: Record<string, unknown>;
  lang?: string;
  dir?: Dir;
  writingMode?: WritingMode;
  footer?: string | false;
  date?: string | false;
  slideNumber?: boolean;
  logo?: string | false;
  logoAlt?: string;
  /** Whether the slide is hidden (issue #173, SPEC A33); per-slide only, never cascaded. */
  hidden?: boolean;
}

export interface Slide {
  /** Stable positional anchor, `s{n}` (contract SPEC A6). */
  id: string;
  config: ResolvedSlideConfig;
  /** The slide's raw Markdown body (kept verbatim for lossless write-back). */
  source: string;
  /**
   * 1-based line in the deck file where `source` starts, so a block's
   * `BlockAnchor.startLine` (0-based, within `source`) maps back to the file as
   * `line + startLine`. Absent on slides not produced by `parse`.
   */
  line?: number;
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
  /** Markdown hooks for this emit only; they win over `setMarkdownHooks` and leave no shared state behind. */
  hooks?: MarkdownHooks;
  /**
   * An extension registry (`createExtensionRegistry`, SPEC A46) for this emit.
   * Its hooks sit below `hooks`, which wins member by member.
   */
  extensions?: ExtensionRegistry;
}

export interface EmitResult {
  html: string;
}
