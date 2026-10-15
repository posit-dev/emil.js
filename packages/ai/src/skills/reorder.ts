import { moveSlide } from '@emiljs/core';
import { SkillError } from '../skill.js';
import type { Skill } from '../skill.js';

export interface ReorderInput {
  /** 0-based index of the slide to move. */
  from: number;
  /** 0-based index it should end up at. */
  to: number;
}

export interface ReorderOutput {
  /** For each position in the new deck, the index that slide had before. */
  order: number[];
}

/**
 * The reference skill: move one slide. Deterministic and model-free, it
 * exercises the whole loop (input schema, parser-level edit, derived diff,
 * round-trip check) and is the template for the skills that do call a model.
 */
export const reorderSlides: Skill<ReorderInput, ReorderOutput> = {
  name: 'reorder-slides',
  description: 'Move one slide to a new position in the deck.',
  inputSchema: {
    type: 'object',
    required: ['from', 'to'],
    additionalProperties: false,
    properties: {
      from: { type: 'integer', minimum: 0 },
      to: { type: 'integer', minimum: 0 },
    },
  },
  async run(deck, { from, to }) {
    const count = deck.slides.length;
    if (from >= count || to >= count) {
      throw new SkillError(
        'INVALID_INPUT',
        `Slide index out of range: the deck has ${count} slides (0 to ${count - 1}).`,
      );
    }
    const order = deck.slides.map((_, i) => i);
    const [moved] = order.splice(from, 1);
    order.splice(to, 0, moved!);
    return { deck: moveSlide(deck, from, to), output: { order } };
  },
};
