/**
 * `@emiljs/react` — the official React renderer. React is a renderer, not the
 * core runtime (DESIGN 5.5): it targets the same HTML contract as the vanilla
 * `@emiljs/core` emitter and is provably behavior-compatible via the shared
 * `@emiljs/contract` conformance oracle. It exists to get incremental DOM
 * reconciliation on live edits (the React-based preview/editor infrastructure).
 */
import { CONTRACT_VERSION } from '@emiljs/contract';

/** The contract version this build of the renderer targets. */
export const SUPPORTED_CONTRACT_VERSION = CONTRACT_VERSION;

export { Deck } from './Deck.js';
export type { DeckProps } from './Deck.js';
export { Slide } from './Slide.js';
export type { SlideProps } from './Slide.js';
export { useEmilDeck } from './context.js';
export type { EmilDeckContext } from './context.js';
