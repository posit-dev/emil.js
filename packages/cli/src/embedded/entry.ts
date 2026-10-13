/**
 * Entry of `dist/emiljs-build.mjs`, the single-file embeddable build (see
 * `scripts/build-embed.mjs`). Importing the embedded assets installs them as
 * the build's asset provider, then the module exposes `buildDeck` and the
 * error types a host catches. Keep this surface small: it is vendored by
 * quarto-cli and pinned to the emil.js release it came from.
 */
import './assets.js';

import { buildDeck as buildDeckWith, type BuildDeckOptions } from '../embed.js';
import { loadEmbeddedHighlighter } from './highlight.js';

export type { BuildDeckOptions };

/**
 * `buildDeck` with the curated Shiki highlighter wired in: a deck that sets
 * `shiki: true` gets highlighted code, the same markup `emiljs build` writes.
 */
export function buildDeck(options: BuildDeckOptions): { outFile: string } {
  return buildDeckWith(options, loadEmbeddedHighlighter);
}
export {
  EmiljsError,
  ThemeNotFoundError,
  toErrorPayload,
  type ErrorPayload,
} from '../errors.js';
export type { BuildWarning, WarningSink } from '../warnings.js';

declare const __EMILJS_VERSION__: string;

/** The emil.js release this bundle was built from (an esbuild `define`). */
export const VERSION: string = __EMILJS_VERSION__;
