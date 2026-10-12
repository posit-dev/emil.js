/**
 * Entry of `dist/emiljs-build.mjs`, the single-file embeddable build (see
 * `scripts/build-embed.mjs`). Importing the embedded assets installs them as
 * the build's asset provider, then the module exposes `buildDeck` and the
 * error types a host catches. Keep this surface small: it is vendored by
 * quarto-cli and pinned to the emil.js release it came from.
 */
import './assets.js';

export { buildDeck, type BuildDeckOptions } from '../embed.js';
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
