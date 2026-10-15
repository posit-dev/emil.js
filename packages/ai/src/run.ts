/**
 * `runSkill` is the only way a skill's result reaches a caller. It validates
 * the input, runs the skill, then re-serializes through `@emiljs/core` and
 * checks the outcome, so the guarantees hold for every skill without each one
 * having to remember them:
 *
 * - the output re-parses and round-trips (`serialize(parse(x)) === x`),
 * - slides the skill added or modified use only the theme's vocabulary,
 * - the reported `changes` are derived from the decks, not self-reported.
 */
import { parse, serialize } from '@emiljs/core';
import type { Deck } from '@emiljs/core';
import _Ajv2020 from 'ajv/dist/2020.js';
import { diffDecks, diffStats, lineDiff } from './diff.js';
import { SkillError } from './skill.js';
import type { Skill, SkillContext, SkillResult } from './skill.js';
import { createVocabularyValidator } from './validate.js';

const Ajv2020 = _Ajv2020 as unknown as typeof _Ajv2020.default;

export async function runSkill<In, Out>(
  skill: Skill<In, Out>,
  deck: Deck,
  input: In,
  ctx: SkillContext = {},
): Promise<SkillResult<Out>> {
  const validateInput = new Ajv2020({ allErrors: true, strict: false }).compile(
    skill.inputSchema,
  );
  if (!validateInput(input)) {
    const detail = (validateInput.errors ?? [])
      .map((e) => `${e.instancePath || '/'} ${e.message}`)
      .join('; ');
    throw new SkillError(
      'INVALID_INPUT',
      `Invalid input for "${skill.name}": ${detail}`,
      validateInput.errors,
    );
  }

  const before = serialize(deck);
  const outcome = await skill.run(deck, input, ctx);
  const source = serialize(outcome.deck);

  let reparsed: Deck;
  try {
    reparsed = parse(source);
  } catch (e) {
    throw new SkillError(
      'REPARSE_FAILED',
      `"${skill.name}" produced a deck that does not re-parse: ${(e as Error).message}`,
    );
  }
  if (serialize(reparsed) !== source) {
    throw new SkillError(
      'NOT_IDEMPOTENT',
      `"${skill.name}" produced a deck that does not round-trip through serialize.`,
    );
  }

  const changes = diffDecks(parse(before), reparsed);

  const touched = changes.flatMap((c) =>
    c.kind === 'added' ? [c.index] : c.kind === 'modified' ? [c.to] : [],
  );
  const issues = createVocabularyValidator(ctx.vocabulary).validateDeck(
    reparsed,
    touched,
    changes.some((c) => c.kind === 'document'),
  );
  if (issues.length > 0) {
    throw new SkillError(
      'VOCABULARY',
      `"${skill.name}" used names outside the theme vocabulary: ${issues
        .map(
          (i) =>
            `${i.slide === null ? 'the document' : `slide ${i.slide + 1}`} ${i.path} ${i.message}`,
        )
        .join('; ')}`,
      issues,
    );
  }

  return {
    deck: reparsed,
    output: outcome.output,
    changes,
    source,
    lines: diffStats(lineDiff(before, source)),
  };
}

/** Parse `source`, run the skill and return the result: the text-to-text entry point for a CLI or agent. */
export function runSkillOnSource<In, Out>(
  skill: Skill<In, Out>,
  source: string,
  input: In,
  ctx: SkillContext = {},
): Promise<SkillResult<Out>> {
  return runSkill(skill, parse(source), input, ctx);
}
