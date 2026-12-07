/** `@emiljs/cli` library entry (programmatic API). The `emiljs` bin is `bin.ts`. */
export { createCli } from './cli.js';
export { build, type BuildOptions } from './commands/build.js';
export { buildDeck, type BuildDeckOptions } from './embed.js';
export {
  consoleSink,
  type BuildWarning,
  type WarningSink,
} from './warnings.js';
export {
  createDevServer,
  renderDevDocument,
  type DevOptions,
} from './commands/dev.js';
export {
  inlineAssets,
  inlineCss,
  type InlineOptions,
  type SkippedAsset,
} from './export/inline.js';
export {
  exportDeck,
  type ExportFormat,
  type ExportOptions,
} from './commands/export.js';
export {
  resolveBrowserPath,
  NoBrowserError,
  type BrowserDriver,
  type ExportPage,
} from './export/browser.js';
export { parseRange } from './export/range.js';
export { loadHighlighter, type Highlighter } from './highlight.js';
export {
  FIRST_PARTY,
  loadExtensions,
  normalizeEntries,
  type FirstPartyLoaders,
  type LoadedExtensions,
  type LoadExtensionsOptions,
} from './extensions.js';
export {
  EmiljsError,
  ExtensionLoadError,
  ThemeNotFoundError,
  InvalidRangeError,
  InvalidOgImageError,
  MissingFormatError,
  StepsFormatError,
  toErrorPayload,
  ERROR_CODES,
  type ErrorLocation,
  type ErrorPayload,
} from './errors.js';
