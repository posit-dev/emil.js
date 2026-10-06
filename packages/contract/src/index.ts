/**
 * `@emiljs/contract` — the emil.js HTML/markup contract, its JSON Schemas, and
 * the shared conformance fixtures. No runtime beyond the DOM normalizer.
 *
 * The normative DOM spec lives in `SPEC.md`; this entry point exposes the
 * schemas, the frontmatter types, and the contract version renderers pin to.
 */
export const CONTRACT_VERSION = '0.1.0';

export type {
  Autoplay,
  Dir,
  DocumentConfig,
  ElementPosition,
  FontDeclaration,
  FontDisplay,
  FontFileDeclaration,
  FontProviderDeclaration,
  Mode,
  SlideConfig,
  WritingMode,
} from './types.js';

export {
  documentSchema,
  schemas,
  slideSchema,
  themeAwareSchema,
} from './schemas.js';
