/**
 * `@emiljs/editor` — the direct-manipulation WYSIWYG layer above `@emiljs/react`
 * (DESIGN 5.8, ROADMAP Stage 7). Ships above the core so the static-first
 * baseline is never compromised: every edit writes back through
 * `@emiljs/core.parse`/`serialize`, never regex-patching the source.
 */
import { CONTRACT_VERSION } from '@emiljs/contract';

/** The contract version this build of the editor targets. */
export const SUPPORTED_CONTRACT_VERSION = CONTRACT_VERSION;

export {
  createTranslator,
  DEFAULT_LOCALE,
  I18nProvider,
  negotiateLocale,
  primaryLanguage,
  registerMessages,
  SUPPORTED_LOCALES,
  useT,
} from './i18n/index.js';
export type {
  Catalog,
  EditorMessageKey,
  I18nProviderProps,
  MessageParams,
  Translator,
} from './i18n/index.js';
export { SlidePropertyEditor } from './SlidePropertyEditor.js';
export type {
  FieldWrapper,
  SlidePropertyEditorProps,
} from './SlidePropertyEditor.js';
export { DocumentThemeEditor } from './DocumentThemeEditor.js';
export type { DocumentThemeEditorProps } from './DocumentThemeEditor.js';
export { ThemePopover } from './ThemePopover.js';
export type { ThemePopoverProps } from './ThemePopover.js';
export { TokenFieldGrid } from './TokenFieldGrid.js';
export type { TokenFieldGridProps } from './TokenFieldGrid.js';
export {
  formatNumericToken,
  NUMERIC_TOKEN_RANGES,
  parseNumericToken,
} from './tokenFields.js';
export type { NumericTokenRange, ParsedNumericToken } from './tokenFields.js';
export { useThemeSwatches } from './themeSwatches.js';
export {
  loadedCss,
  loadedVariants,
  useLoadedVariants,
} from './loadedVariants.js';
export { ColorPicker, type ColorPickerProps } from './ColorPicker.js';
export { formatTokenField, parseTokenField } from './tokens.js';
export {
  formatGradient,
  formatImageUrl,
  parseGradient,
  parseImageUrl,
  sniffBackgroundKind,
} from './background.js';
export type {
  BackgroundKind,
  GradientState,
  GradientStop,
} from './background.js';
export { BlockTextEditor } from './BlockTextEditor.js';
export type { BlockTextEditorProps } from './BlockTextEditor.js';
export {
  blockText,
  isBlockLocked,
  isFencedWrapper,
  isSlideHidden,
  isSlideLocked,
  readCropAttr,
  readFlipAttr,
  readHiddenAttr,
  readLockedAttr,
  readOpacityAttr,
  replaceBlockText,
  offsetPositionAttrs,
  resetPositionAttrs,
  setCropAttr,
  setFlipAttr,
  setHiddenAttr,
  setLockedAttr,
  setOpacityAttr,
  setPositionAttrs,
  wrapBlockText,
  readTableSizing,
  setTableSizing,
  type TableSizing,
} from './blocks.js';
export type { FlipValue } from './blocks.js';
export {
  DEFAULT_FIND_OPTIONS,
  compileQuery,
  findInDeck,
  findInSlide,
  replaceMatches,
} from './search.js';
export type { FindMatch, FindOptions, SearchableSlide } from './search.js';
export {
  insertIntoChild,
  readChildAttrs,
  setChildAttrs,
  setChildWidths,
  structuralChildClass,
  structuralChildEls,
  structuralChildren,
} from './childBlocks.js';
export { elementToMarkdown, isAlignableElement } from './richText.js';
export { DragResizeOverlay } from './DragResizeOverlay.js';
export type { DragResizeOverlayProps } from './DragResizeOverlay.js';
export { BackgroundOverlay } from './BackgroundOverlay.js';
export type { BackgroundOverlayProps } from './BackgroundOverlay.js';
export { CropOverlay } from './CropOverlay.js';
export type { CropOverlayProps } from './CropOverlay.js';
export {
  alignBoxes,
  angleDeg,
  boxToRect,
  cropTransform,
  distributeBoxes,
  dragBox,
  rectToBox,
  resizeBox,
  resizeCropBox,
  rotatedBounds,
  rotateBox,
} from './geometry.js';
export type {
  AlignAction,
  Box,
  CropBox,
  CropHandle,
  DistributeAxis,
  Rect,
  ResizeHandle,
} from './geometry.js';
export {
  buildSnapLines,
  DEFAULT_SNAP_THRESHOLD_PX,
  gridLines,
  blockLines,
  guideLines,
  slideLines,
  snapMove,
  snapResizeBox,
  snapThreshold,
  spacingSnap,
} from './snap.js';
export type {
  CanvasUnits,
  Guide,
  SnapGap,
  SnapLine,
  SnapOptions,
  SnapResult,
  SnapSource,
} from './snap.js';
export { findSlideEl, readPositionStyle } from './useBlockBoxes.js';
export {
  nextPlaceholder,
  placeholderEditTarget,
  placeholdersInSlide,
} from './placeholderNav.js';
export {
  BLOCK_TYPE_ATTR,
  BLOCK_TYPE_EVENT,
  BLOCK_TYPES,
  blockTypeOfTag,
  convertBlockType,
} from './blockType.js';
export type { BlockType } from './blockType.js';
export { getElementKind, isImageElement } from './elementKind.js';
export type { ElementKind } from './elementKind.js';
export { getActiveTableGrid } from './tableGrid.js';
export type { TableAlign, TableGridHandle } from './tableGrid.js';
