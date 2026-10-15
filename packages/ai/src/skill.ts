/**
 * The skill contract (DESIGN 5.11). A skill is a narrow, inspectable operation
 * over a parsed `Deck`: it returns a new `Deck`, never a string patch, and the
 * framework (`runSkill`) re-serializes it through `@emiljs/core`, derives the
 * diff and checks the result, so a skill cannot misreport what it changed.
 */
import type { Deck } from '@emiljs/core';
import type { ThemeVocabulary } from '@emiljs/themes';
import type { SlideMeasurer } from './measure.js';

/**
 * A file the model should look at. `src` is the path or URL exactly as the deck
 * writes it: a skill never sees the filesystem, so the host resolves it
 * (against the deck's folder) and decides how to hand it to the model.
 */
export interface ModelAttachment {
  kind: 'image';
  src: string;
}

/** One request to the model a skill is run against. */
export interface ModelRequest {
  /** Instructions that frame the task. */
  system?: string;
  /** The task input. */
  prompt: string;
  /** Images the prompt refers to. A host whose model cannot see images may ignore these. */
  attachments?: ModelAttachment[];
  /** A JSON Schema the reply must satisfy, when the reply is JSON. */
  schema?: object;
  signal?: AbortSignal;
}

/**
 * The model seam. Where the model runs (local or hosted) is the host's concern,
 * never the skill's (DESIGN 5.11, an open question): a skill only calls
 * `complete` and gets text back.
 */
export interface ModelClient {
  complete(request: ModelRequest): Promise<string>;
}

export interface SkillContext {
  /** Required only by skills that generate text (alt text, translations, drafts). */
  model?: ModelClient;
  /**
   * Measures how a deck lays out in a real browser. Required only by skills
   * that fix layout (`tighten-overflow`); see `createPageMeasurer`.
   */
  measure?: SlideMeasurer;
  /** The active theme's vocabulary. Defaults to the bundled one. */
  vocabulary?: ThemeVocabulary;
  signal?: AbortSignal;
}

/** What a skill hands back: the new deck and whatever it wants to report. */
export interface SkillOutcome<Out> {
  deck: Deck;
  output: Out;
}

/** A single reviewable change between two decks, derived from the decks (see `diffDecks`). */
export type Change =
  | { kind: 'document' }
  | { kind: 'moved'; from: number; to: number }
  | { kind: 'added'; index: number }
  | { kind: 'removed'; index: number }
  | {
      kind: 'modified';
      from: number;
      to: number;
      fields: ('frontmatter' | 'source')[];
    };

/** The result of running a skill through `runSkill`. */
export interface SkillResult<Out> {
  /** The new deck, re-parsed from `source` so ids, config and blocks are consistent. */
  deck: Deck;
  output: Out;
  /** Structural summary of what changed, derived from the before and after decks. */
  changes: Change[];
  /** The serialized deck after the skill ran. */
  source: string;
  /** Line counts of the serialized diff, for a quick size check. */
  lines: { added: number; removed: number };
}

export interface Skill<In, Out> {
  /** kebab-case identifier, unique in a registry. */
  name: string;
  /** One sentence an agent can read to decide whether to use the skill. */
  description: string;
  /** JSON Schema for `In`. `runSkill` validates the input against it first. */
  inputSchema: object;
  run(deck: Deck, input: In, ctx: SkillContext): Promise<SkillOutcome<Out>>;
}

export type SkillErrorCode =
  | 'INVALID_INPUT'
  | 'NO_MODEL'
  | 'NO_MEASURER'
  | 'REPARSE_FAILED'
  | 'NOT_IDEMPOTENT'
  | 'VOCABULARY';

/** A failure a skill or the framework raises on purpose, with a code a caller can switch on. */
export class SkillError extends Error {
  readonly code: SkillErrorCode;
  readonly details?: unknown;

  constructor(code: SkillErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'SkillError';
    this.code = code;
    this.details = details;
  }
}

/** The model from a context, or a `NO_MODEL` error for skills that need one. */
export function requireModel(ctx: SkillContext): ModelClient {
  if (!ctx.model) {
    throw new SkillError(
      'NO_MODEL',
      'This skill generates text and needs a model: pass `ctx.model`.',
    );
  }
  return ctx.model;
}

/** The measurer from a context, or a `NO_MEASURER` error for skills that need one. */
export function requireMeasurer(ctx: SkillContext): SlideMeasurer {
  if (!ctx.measure) {
    throw new SkillError(
      'NO_MEASURER',
      'This skill measures the layout in a browser and needs a measurer: pass `ctx.measure` (see `createPageMeasurer`).',
    );
  }
  return ctx.measure;
}
