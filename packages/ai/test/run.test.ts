import { parse, serialize } from '@emiljs/core';
import { describe, expect, test } from 'vitest';
import {
  SkillError,
  getSkill,
  lineDiff,
  listSkills,
  reorderSlides,
  requireModel,
  runSkill,
  runSkillOnSource,
} from '../src/index.js';
import type { Skill } from '../src/index.js';

const DECK = `---
title: Demo
---

# One

First slide.

***

---
variant: section
---

# Two

***

## Three

- a
- b

***

## Four

Last.
`;

describe('reorder-slides through runSkill', () => {
  test('moves one slide, and the diff touches only that slide', async () => {
    const before = serialize(parse(DECK));
    const result = await runSkillOnSource(reorderSlides, DECK, {
      from: 3,
      to: 1,
    });

    const reparsed = parse(result.source);
    expect(reparsed.slides.map((s) => s.source.split('\n')[0])).toEqual([
      '# One',
      '## Four',
      '# Two',
      '## Three',
    ]);
    // One slide moved: its 3 lines and its separator (a blank, `***`, a blank)
    // are removed and re-added, and no other slide's text is touched.
    expect(result.changes).toEqual([{ kind: 'moved', from: 3, to: 1 }]);
    expect(result.lines).toEqual({ added: 6, removed: 6 });
    const touched = lineDiff(before, result.source)
      .filter((l) => l.op !== ' ')
      .map((l) => l.text);
    expect(new Set(touched)).toEqual(new Set(['## Four', '', 'Last.', '***']));
    expect(result.output.order).toEqual([0, 3, 1, 2]);
    expect(result.source).not.toBe(before);
  });

  test('the result round-trips and re-parses to the same deck', async () => {
    const result = await runSkillOnSource(reorderSlides, DECK, {
      from: 0,
      to: 2,
    });
    expect(serialize(parse(result.source))).toBe(result.source);
    expect(serialize(result.deck)).toBe(result.source);
    // Positional ids were renumbered by the re-parse.
    expect(result.deck.slides.map((s) => s.id)).toEqual([
      's1',
      's2',
      's3',
      's4',
    ]);
  });

  test('a no-op move changes nothing', async () => {
    const result = await runSkillOnSource(reorderSlides, DECK, {
      from: 1,
      to: 1,
    });
    expect(result.changes).toEqual([]);
    expect(result.lines).toEqual({ added: 0, removed: 0 });
  });

  test('rejects input that does not match the schema', async () => {
    await expect(
      runSkillOnSource(reorderSlides, DECK, { from: -1, to: 0 }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(
      runSkillOnSource(reorderSlides, DECK, { from: 0 } as never),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });

  test('rejects an out-of-range index with a readable message', async () => {
    await expect(
      runSkillOnSource(reorderSlides, DECK, { from: 0, to: 9 }),
    ).rejects.toThrow(/out of range/);
  });
});

describe('framework checks on a skill result', () => {
  const setVariant = (variant: string): Skill<object, null> => ({
    name: 'set-variant',
    description: 'test skill',
    inputSchema: { type: 'object' },
    async run(deck) {
      const slides = deck.slides.map((slide, i) =>
        i === 1
          ? { ...slide, frontmatter: { ...slide.frontmatter, variant } }
          : slide,
      );
      return { deck: { ...deck, slides }, output: null };
    },
  });

  test('a modified slide is reported as modified, frontmatter only', async () => {
    const result = await runSkillOnSource(setVariant('statement'), DECK, {});
    expect(result.changes).toEqual([
      { kind: 'modified', from: 1, to: 1, fields: ['frontmatter'] },
    ]);
    expect(result.lines.added).toBeGreaterThan(0);
  });

  test('a variant outside the theme vocabulary is rejected', async () => {
    const error = await runSkillOnSource(setVariant('not-a-variant'), DECK, {})
      .then(() => null)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SkillError);
    expect(error).toMatchObject({ code: 'VOCABULARY' });
    expect((error as Error).message).toMatch(/slide 2/);
  });

  test('a custom vocabulary from the context is honoured', async () => {
    const result = await runSkillOnSource(
      setVariant('not-a-variant'),
      DECK,
      {},
      { vocabulary: { variants: ['not-a-variant'] } },
    );
    expect(result.deck.slides[1]?.config.variant).toEqual(['not-a-variant']);
  });

  test('a pre-existing bad name on an untouched slide does not fail the skill', async () => {
    const source = `${DECK}\n***\n\n---\nclass: bogus\n---\n\n## Five\n`;
    const result = await runSkillOnSource(reorderSlides, source, {
      from: 0,
      to: 1,
    });
    expect(result.changes).toEqual([{ kind: 'moved', from: 0, to: 1 }]);
  });

  test('a slide the skill adds is vocabulary-checked', async () => {
    const addBad: Skill<object, null> = {
      name: 'add-bad',
      description: 'test skill',
      inputSchema: { type: 'object' },
      async run(deck) {
        const extra = {
          ...deck.slides[0]!,
          frontmatter: { style: { 'no-such-token': 'red' } },
          source: '## Extra',
        };
        return {
          deck: { ...deck, slides: [...deck.slides, extra] },
          output: null,
        };
      },
    };
    await expect(runSkillOnSource(addBad, DECK, {})).rejects.toMatchObject({
      code: 'VOCABULARY',
    });
  });

  test('a skill that returns frontmatter the schema rejects fails to re-parse', async () => {
    const broken: Skill<object, null> = {
      name: 'broken',
      description: 'test skill',
      inputSchema: { type: 'object' },
      async run(deck) {
        const slides = deck.slides.map((slide, i) =>
          i === 0 ? { ...slide, frontmatter: { notAKey: true } } : slide,
        );
        return { deck: { ...deck, slides }, output: null };
      },
    };
    await expect(runSkillOnSource(broken, DECK, {})).rejects.toMatchObject({
      code: 'REPARSE_FAILED',
    });
  });

  test('runSkill takes a parsed deck as well as source', async () => {
    const result = await runSkill(reorderSlides, parse(DECK), {
      from: 1,
      to: 0,
    });
    expect(result.changes).toHaveLength(1);
  });
});

describe('the model seam and the registry', () => {
  test('requireModel throws NO_MODEL without one, and returns it with one', () => {
    expect(() => requireModel({})).toThrow(SkillError);
    const model = { complete: async () => 'ok' };
    expect(requireModel({ model })).toBe(model);
  });

  test('lists skills with their descriptions and input schemas', () => {
    const info = listSkills();
    expect(info.map((s) => s.name)).toContain('reorder-slides');
    expect(info[0]).toMatchObject({
      description: expect.any(String),
      inputSchema: expect.objectContaining({ type: 'object' }),
    });
    expect(getSkill('reorder-slides')).toBe(reorderSlides);
    expect(getSkill('nope')).toBeUndefined();
  });
});
