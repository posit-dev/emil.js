/** `@emiljs/cli` library entry (programmatic API). The `emiljs` bin is `bin.ts`. */
export { createCli } from './cli.js';
export { build, type BuildOptions } from './commands/build.js';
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
