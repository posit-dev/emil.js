/**
 * `@emiljs/runtime` — the deck-mode enhancement layer. Pure progressive
 * enhancement over the static contract DOM: `enhance()` upgrades a `.emiljs`
 * container to deck mode, `destroy()` restores the Stage 0 static artifact
 * (DESIGN 5.2). Vanilla, framework-agnostic.
 */
import { CONTRACT_VERSION } from '@emiljs/contract';
// Type-only import: the runtime enhances a DOM core already emitted and must
// never pull @emiljs/core runtime code into its bundle (ROADMAP §3).
import type { Mode } from '@emiljs/core';

export const SUPPORTED_CONTRACT_VERSION = CONTRACT_VERSION;

/** Render modes shared with the contract; the runtime drives `deck`. */
export type RuntimeMode = Mode;

export { enhance, Deck } from './deck.js';
export type {
  DeckEvent,
  DeckEventPayload,
  Duration,
  EmilDeck,
  Handler,
  RuntimeOptions,
  TransitionName,
} from './types.js';
