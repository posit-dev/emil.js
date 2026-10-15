/**
 * `@emiljs/ai`: AI authoring as discrete, composable skills over the parser
 * and vocabulary (DESIGN 5.11), not a monolithic "AI mode". An AI is another
 * front-end onto the same source contract, so skills sit above the core and the
 * static-first artifact never depends on them. Every skill edits a parsed
 * `Deck`; `runSkill` serializes it, checks the result and derives the diff.
 */
export { SkillError, requireMeasurer, requireModel } from './skill.js';
export type {
  Change,
  ModelAttachment,
  ModelClient,
  ModelRequest,
  Skill,
  SkillContext,
  SkillErrorCode,
  SkillOutcome,
  SkillResult,
} from './skill.js';
export { runSkill, runSkillOnSource } from './run.js';
export { createPageMeasurer, extractMetrics } from './measure.js';
export type {
  BlockMetrics,
  PageLike,
  PageMeasurerOptions,
  SlideMeasurer,
  SlideMetrics,
  UnitMetrics,
} from './measure.js';
export {
  fontSizeToken,
  largestScale,
  planCuts,
  usedAt,
  wrapLines,
} from './fit.js';
export type { Cut, Heading } from './fit.js';
export { diffDecks, diffStats, lineDiff } from './diff.js';
export type { DiffLine } from './diff.js';
export {
  createVocabularyValidator,
  validateDeckVocabulary,
} from './validate.js';
export type { VocabularyIssue } from './validate.js';
export { getSkill, listSkills, skills } from './registry.js';
export type { AnySkill, SkillInfo } from './registry.js';
export { a11yRepair, auditDeck } from './skills/a11y-repair.js';
export type {
  A11yFinding,
  A11yFix,
  A11yRepairInput,
  A11yRepairOutput,
  A11yRule,
} from './skills/a11y-repair.js';
export { draftFromOutline } from './skills/draft.js';
export type { DraftInput, DraftOutput } from './skills/draft.js';
export { reorderSlides } from './skills/reorder.js';
export { restyle } from './skills/restyle.js';
export type {
  RestyleInput,
  RestyleOutput,
  SlideStylePatch,
} from './skills/restyle.js';
export { suggestLayout, wrapInColumns } from './skills/suggest-layout.js';
export type {
  LayoutSuggestion,
  SuggestLayoutInput,
  SuggestLayoutOutput,
} from './skills/suggest-layout.js';
export { tightenOverflow } from './skills/tighten-overflow.js';
export type {
  TightenFix,
  TightenInput,
  TightenOutput,
} from './skills/tighten-overflow.js';
export { translate } from './skills/translate.js';
export type {
  TranslateInput,
  TranslateOutput,
  TranslateUnresolved,
} from './skills/translate.js';
export type { ReorderInput, ReorderOutput } from './skills/reorder.js';
