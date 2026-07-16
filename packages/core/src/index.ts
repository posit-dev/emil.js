/**
 * `@emiljs/core` — the environment-agnostic engine: preparser, Markdown parser,
 * contract-HTML emitter, and (shipped alongside) the baseline static CSS.
 * Static-first: the output renders, navigates, and prints with zero JS
 * (DESIGN 5.2). No framework dependency, no viewer-side runtime requirement.
 */
import { CONTRACT_VERSION } from '@emiljs/contract';

/** The contract version this build of core targets. */
export const SUPPORTED_CONTRACT_VERSION = CONTRACT_VERSION;

export { preparse } from './preparse.js';
export type { FrontmatterBlock, PreparseResult, RawSlide } from './preparse.js';
export { parse } from './parse.js';
export { serialize } from './serialize.js';
export { emit } from './emit.js';
export type {
  Deck,
  DocumentConfig,
  EmitOptions,
  EmitResult,
  Mode,
  ResolvedSlideConfig,
  Slide,
  SlideConfig,
} from './types.js';
