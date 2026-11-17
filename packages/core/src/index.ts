/**
 * `@emiljs/core` — the environment-agnostic engine: preparser, Markdown parser,
 * contract-HTML emitter, and (shipped alongside) the baseline static CSS.
 * Static-first: slide content renders and prints as static HTML+CSS
 * (DESIGN 5.2); interactive navigation is a runtime enhancement. No framework
 * dependency, and the static content/print path needs no viewer-side runtime.
 */
import { CONTRACT_VERSION } from '@emiljs/contract';

/** The contract version this build of core targets. */
export const SUPPORTED_CONTRACT_VERSION = CONTRACT_VERSION;

export {
  DECK_FILENAME,
  extractAssetRefs,
  isLocalTemplateFile,
  localTemplateFileName,
} from './folder.js';
export {
  fontFaceCss,
  fontHeadHtml,
  fontProviderCssUrls,
  fontSources,
  fontWarnings,
  googleFontCssUrl,
  providerFonts,
} from './fonts.js';
export { preparse, FrontmatterYamlError } from './preparse.js';
export type { FrontmatterBlock, PreparseResult, RawSlide } from './preparse.js';
export { parse } from './parse.js';
export { getSlideSourceOffsets, serialize } from './serialize.js';
export {
  duplicateSlide,
  insertBlock,
  insertSlideAfter,
  mapIndexAfterMove,
  mergeLayoutSkeletons,
  moveBlock,
  moveSlide,
  removeBlock,
  removeSlide,
} from './reorder.js';
export { emit } from './emit.js';
export {
  renderMarkdown,
  renderDefaults,
  blockAnchors,
  inspectSlide,
  nestedTextRegions,
  slideStyleEntries,
  containerStyleEntries,
  slideClasses,
  slideVariant,
  slideAriaLabel,
  isDefaultCurrentSlide,
  footerContent,
  logoContent,
  backgroundMedia,
  IFRAME_SANDBOX,
  setMarkdownHooks,
} from './render.js';
export {
  createExtensionRegistry,
  extensionCss,
  extensionsKeySchema,
  mergeExtensionTemplates,
  validateExtensionsKey,
  SUPPORTED_EXTENSION_API_VERSION,
} from './extensions.js';
export type {
  BoundFenceHandler,
  CreateExtensionRegistryOptions,
  ExtensionInput,
  ExtensionRegistry,
  ExtensionReportEntry,
} from './extensions.js';
export { slideNotes, setSlideNotes, hasSlideNotes } from './notes.js';
export type {
  BackgroundMedia,
  StyleEntry,
  BlockAnchor,
  FooterContent,
  LogoContent,
  MarkdownHooks,
  CalloutDefaults,
  NotesMode,
  RenderDefaults,
  RenderMath,
  SlideBlock,
  SlideBlockKind,
  SlideBlockPosition,
  SlideHeading,
  SlideImage,
  SlideInspection,
  SlideListItem,
  SlideText,
} from './render.js';
export type {
  Deck,
  DocumentConfig,
  ElementPosition,
  FontDeclaration,
  FontDisplay,
  EmitOptions,
  EmitResult,
  Mode,
  ResolvedSlideConfig,
  Slide,
  SlideConfig,
} from './types.js';
