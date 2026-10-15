import { blockAnchors, inspectSlide, parse } from '@emiljs/core';
import type { Deck } from '@emiljs/core';
import { describe, expect, test } from 'vitest';
import {
  fontSizeToken,
  largestScale,
  planCuts,
  runSkill,
  runSkillOnSource,
  tightenOverflow,
  usedAt,
  wrapLines,
} from '../src/index.js';
import type { SlideMeasurer, SlideMetrics } from '../src/index.js';

// -- The arithmetic ----------------------------------------------------------

describe('wrapLines', () => {
  test('wraps greedily and re-wraps at a smaller scale', () => {
    // Five words of 100px with 10px spaces in 330px: 3 per line (320), so 2 lines.
    expect(wrapLines([100, 100, 100, 100, 100], 10, 330, 1)).toBe(2);
    // At 0.5 each is 50px with 5px spaces: all five fit in 270px, one line.
    expect(wrapLines([100, 100, 100, 100, 100], 10, 330, 0.5)).toBe(1);
    expect(wrapLines([], 10, 330, 1)).toBe(0);
  });

  test('a word wider than the line sits on its own line', () => {
    expect(wrapLines([500, 50], 10, 300, 1)).toBe(2);
  });
});

const slide = (overrides: Partial<SlideMetrics> = {}): SlideMetrics => ({
  measured: true,
  canvas: { width: 1280, height: 720 },
  fontSize: 40,
  available: 600,
  used: 700,
  blocks: [],
  units: [],
  ...overrides,
});

describe('usedAt and largestScale', () => {
  test('are exact at the measured size', () => {
    const m = slide({
      used: 400,
      units: [
        {
          kind: 'text',
          height: 100,
          lineHeight: 50,
          width: 330,
          words: [100, 100, 100, 100, 100],
          space: 10,
        },
        { kind: 'fixed', height: 120 },
        { kind: 'scaled', height: 80 },
      ],
    });
    expect(usedAt(m, 1)).toBe(400);
  });

  test('fixed content does not shrink, scaled content does, text re-wraps', () => {
    const m = slide({
      used: 400,
      units: [
        {
          kind: 'text',
          height: 100,
          lineHeight: 50,
          width: 330,
          words: [100, 100, 100, 100, 100],
          space: 10,
        },
        { kind: 'fixed', height: 120 },
        { kind: 'scaled', height: 80 },
      ],
    });
    // rest = 400 - 300 = 100, scaled by 0.5; text goes 2 lines -> 1 (100 * 0.5 * 1/2); fixed stays; scaled halves.
    expect(usedAt(m, 0.5)).toBe(100 * 0.5 + 25 + 120 + 40);
  });

  test('finds the largest scale that fits with a margin, or null', () => {
    const m = slide({ used: 700, units: [{ kind: 'scaled', height: 700 }] });
    // 700k <= 600 * 0.985 = 591  ->  k = 0.84
    expect(largestScale(m, { min: 0.5 })).toBe(0.84);
    expect(largestScale(m, { min: 0.9 })).toBeNull();
  });

  test('fontSizeToken is a share of the canvas width, rounded down', () => {
    expect(fontSizeToken(slide({ fontSize: 40.96 }), 1)).toBe('3.2%');
    expect(fontSizeToken(slide({ fontSize: 40 }), 0.79)).toBe('2.46%');
  });
});

describe('planCuts', () => {
  const block = (i: number) => ({
    anchor: `b${i}`,
    tag: 'P',
    top: i * 70,
    bottom: i * 70 + 50,
  });
  const m = slide({
    available: 600,
    blocks: Array.from({ length: 12 }, (_, i) => block(i)),
  });
  const cuts = Array.from({ length: 11 }, (_, i) => ({
    line: (i + 1) * 2,
    top: (i + 1) * 70,
    prevBottom: i * 70 + 50,
  }));

  test('cuts as late as fits, so there are as few pieces as possible', () => {
    // 12 blocks need 830px; a piece of 8 blocks is 540px, 9 is 610px: cut before index 8.
    expect(planCuts(m, cuts, null)).toEqual([7]);
  });

  test('repeats a heading on every later piece', () => {
    const heading = { height: 50, gap: 20 };
    // The second piece carries the 70px heading, so it holds one block fewer.
    const many = slide({
      available: 600,
      blocks: Array.from({ length: 20 }, (_, i) => block(i)),
    });
    const cutsMany = Array.from({ length: 19 }, (_, i) => ({
      line: (i + 1) * 2,
      top: (i + 1) * 70,
      prevBottom: i * 70 + 50,
    }));
    const chosen = planCuts(many, cutsMany, heading)!;
    expect(chosen.length).toBeGreaterThanOrEqual(2);
    // Every piece fits: first is blocks [0, c0), later ones are heading + [c, next).
    const edges = [...chosen, cutsMany.length];
    let startTop = 0;
    edges.forEach((c, i) => {
      const end =
        c === cutsMany.length ? 19 * 70 + 50 : cutsMany[c]!.prevBottom;
      const prefix = i === 0 ? 0 : 70;
      expect(prefix + end - startTop).toBeLessThanOrEqual(600);
      if (c < cutsMany.length) startTop = cutsMany[c]!.top;
    });
  });

  test('is null when no cut can make a piece fit', () => {
    expect(planCuts(m, [], null)).toBeNull();
    const tall = slide({
      available: 100,
      blocks: [block(0), { ...block(1), bottom: 1000 }],
    });
    expect(
      planCuts(tall, [{ line: 2, top: 70, prevBottom: 50 }], null),
    ).toBeNull();
  });
});

// -- The skill, against a toy layout engine -----------------------------------

/**
 * A toy browser: each top-level block is one 50px line with a 20px gap, a list
 * item likewise, and a slide's `font-size` token scales every size. `extra` is
 * layout the arithmetic cannot know about, added once the slide is shrunk.
 */
function toyMeasurer(
  options: { extra?: number; calls?: { n: number } } = {},
): SlideMeasurer {
  return {
    async measure(deck: Deck) {
      if (options.calls) options.calls.n++;
      return deck.slides.map((s): SlideMetrics => {
        if (s.frontmatter?.hidden) {
          return {
            measured: false,
            canvas: { width: 0, height: 0 },
            fontSize: 0,
            available: 0,
            used: 0,
            blocks: [],
            units: [],
          };
        }
        const pct = parseFloat(
          (s.frontmatter?.style as { 'font-size'?: string } | undefined)?.[
            'font-size'
          ] ?? '',
        );
        const k = Number.isNaN(pct) ? 1 : pct / 3.125;
        const { listItems } = inspectSlide(s.source);
        let y = 0;
        const units: SlideMetrics['units'] = [];
        const blocks = blockAnchors(s.source).map((b, i) => {
          const items = listItems.filter((li) => li.anchor === b.anchor);
          const count = items.length || 1;
          const top = y;
          const bottom = top + (count * 70 - 20) * k;
          y = bottom + 20 * k;
          for (let n = 0; n < count; n++) {
            units.push({
              kind: 'text',
              height: 50 * k,
              lineHeight: 50 * k,
              width: 1000,
              words: [200 * k, 200 * k],
              space: 10 * k,
            });
          }
          return {
            anchor: b.anchor,
            tag:
              i === 0 && s.source.startsWith('## ')
                ? 'H2'
                : items.length
                  ? 'UL'
                  : 'P',
            top,
            bottom,
            ...(items.length
              ? {
                  items: items.map((_, n) => ({
                    top: top + n * 70 * k,
                    bottom: top + (n * 70 + 50) * k,
                  })),
                }
              : {}),
          };
        });
        const used =
          (blocks.at(-1)?.bottom ?? 0) + (k < 1 ? (options.extra ?? 0) : 0);
        return {
          measured: true,
          canvas: { width: 1280, height: 720 },
          fontSize: 40 * k,
          available: 600,
          used,
          blocks,
          units,
        };
      });
    },
  };
}

const paragraphs = (n: number) =>
  Array.from({ length: n }, (_, i) => `Line ${i + 1}`).join('\n\n');

describe('tighten-overflow', () => {
  test('needs a measurer', async () => {
    await expect(
      runSkillOnSource(tightenOverflow, '## T\n\nx', {}),
    ).rejects.toMatchObject({ code: 'NO_MEASURER' });
  });

  test('leaves a deck that fits exactly as it is', async () => {
    const calls = { n: 0 };
    const result = await runSkillOnSource(
      tightenOverflow,
      `## T\n\n${paragraphs(3)}`,
      {},
      { measure: toyMeasurer({ calls }) },
    );
    expect(result.changes).toEqual([]);
    expect(result.output).toEqual({
      overflowing: [],
      fixed: [],
      unresolved: [],
    });
    expect(calls.n).toBe(1);
  });

  test('shrinks the least that fits, in the slide frontmatter only', async () => {
    // 10 blocks: 680px against 600. 680k <= 591 -> k = 0.86 -> 40 * 0.86 / 1280 = 2.68%.
    const result = await runSkillOnSource(
      tightenOverflow,
      `## T\n\n${paragraphs(9)}`,
      {},
      { measure: toyMeasurer() },
    );
    expect(result.output.overflowing).toEqual([{ slide: 0, over: 80 }]);
    expect(result.output.fixed).toEqual([
      { slide: 0, remedy: 'font-size', fontSize: '2.68%' },
    ]);
    expect(result.deck.slides[0]!.frontmatter).toEqual({
      style: { 'font-size': '2.68%' },
    });
    expect(result.changes).toEqual([
      { kind: 'modified', from: 0, to: 0, fields: ['frontmatter'] },
    ]);
    expect(result.deck.slides[0]!.source).toBe(`## T\n\n${paragraphs(9)}`);
  });

  test("keeps the slide's other tokens and frontmatter when it shrinks", async () => {
    const source = `---\ntitle: x\n---\n\n---\nclass: center\nstyle:\n  accent: "#111111"\n---\n\n## T\n\n${paragraphs(9)}`;
    const result = await runSkillOnSource(
      tightenOverflow,
      source,
      {},
      { measure: toyMeasurer() },
    );
    expect(result.deck.slides[0]!.frontmatter).toEqual({
      class: 'center',
      style: { accent: '#111111', 'font-size': '2.68%' },
    });
  });

  test('measures again, and tightens a shrink that did not quite fit', async () => {
    // The toy adds 30px the arithmetic cannot see to a shrunk slide, so the first try overflows.
    const calls = { n: 0 };
    const result = await runSkillOnSource(
      tightenOverflow,
      `## T\n\n${paragraphs(9)}`,
      {},
      { measure: toyMeasurer({ extra: 30, calls }) },
    );
    // First k = 0.86 (2.68%); 680 * 0.86 + 30 = 614 > 600. Tightened by 6%: 0.81 -> 2.53%.
    expect(result.output.fixed).toEqual([
      { slide: 0, remedy: 'font-size', fontSize: '2.53%' },
    ]);
    expect(result.output.unresolved).toEqual([]);
    expect(calls.n).toBe(4);
  });

  test('splits when shrinking would go below the floor, repeating the heading', async () => {
    // 20 blocks: 1380px, far past what 75% can hold.
    const source = `## T\n\n${paragraphs(19)}`;
    const result = await runSkillOnSource(
      tightenOverflow,
      source,
      {},
      { measure: toyMeasurer() },
    );
    const slides = result.deck.slides;
    expect(result.output.fixed).toEqual([
      { slide: 0, remedy: 'split', into: 3 },
    ]);
    expect(slides).toHaveLength(3);
    expect(slides.every((s) => s.source.startsWith('## T\n\nLine '))).toBe(
      true,
    );
    // Every line appears once, in order.
    const lines = slides.flatMap((s) => s.source.match(/^Line \d+$/gm) ?? []);
    expect(lines).toEqual(
      Array.from({ length: 19 }, (_, i) => `Line ${i + 1}`),
    );
    expect(result.output.unresolved).toEqual([]);
    expect(result.changes.map((c) => c.kind)).toContain('added');
  });

  test('splits a long list between its items', async () => {
    const items = Array.from({ length: 16 }, (_, i) => `- Item ${i + 1}`).join(
      '\n',
    );
    const result = await runSkillOnSource(
      tightenOverflow,
      `## T\n\n${items}`,
      {},
      { measure: toyMeasurer() },
    );
    expect(result.output.fixed[0]).toMatchObject({ remedy: 'split' });
    const slides = result.deck.slides;
    expect(slides.length).toBeGreaterThan(1);
    expect(
      slides.flatMap((s) => s.source.match(/^- Item \d+$/gm) ?? []),
    ).toEqual(items.split('\n'));
    expect(slides.every((s) => s.source.startsWith('## T\n\n- Item'))).toBe(
      true,
    );
  });

  test('minScale picks between shrinking and splitting, and split can be turned off', async () => {
    const source = `## T\n\n${paragraphs(9)}`;
    const strict = await runSkillOnSource(
      tightenOverflow,
      source,
      { minScale: 0.95 },
      { measure: toyMeasurer() },
    );
    expect(strict.output.fixed[0]).toMatchObject({ remedy: 'split' });

    const off = await runSkillOnSource(
      tightenOverflow,
      source,
      { minScale: 0.95, split: false },
      { measure: toyMeasurer() },
    );
    expect(off.changes).toEqual([]);
    expect(off.output.unresolved[0]!.reason).toMatch(/Splitting is turned off/);
  });

  test('reports what cannot be fixed, and leaves it alone', async () => {
    // One slide that overflows with nothing to cut: a single block far too tall.
    const tooTall: SlideMeasurer = {
      async measure(deck) {
        return deck.slides.map(() => ({
          measured: true,
          canvas: { width: 1280, height: 720 },
          fontSize: 40,
          available: 600,
          used: 2000,
          blocks: [{ anchor: 'b0', tag: 'P', top: 0, bottom: 2000 }],
          units: [{ kind: 'fixed' as const, height: 2000 }],
        }));
      },
    };
    const result = await runSkillOnSource(
      tightenOverflow,
      'One big thing.',
      {},
      { measure: tooTall },
    );
    expect(result.changes).toEqual([]);
    expect(result.output.unresolved).toEqual([
      {
        slide: 0,
        reason:
          'It does not fit even at 75% of its font size. It cannot be split either: a single block or image is taller than the slide.',
      },
    ]);
  });

  test('only touches the slides it is asked about, and skips a hidden one', async () => {
    const source = [
      `## A\n\n${paragraphs(9)}`,
      `## B\n\n${paragraphs(9)}`,
      `---\nhidden: true\n---\n\n## C\n\n${paragraphs(30)}`,
    ].join('\n\n***\n\n');
    const only = await runSkillOnSource(
      tightenOverflow,
      source,
      { slides: [1] },
      { measure: toyMeasurer() },
    );
    expect(only.output.fixed.map((f) => f.slide)).toEqual([1]);
    expect(only.deck.slides[0]!.frontmatter).toBeNull();

    const all = await runSkillOnSource(
      tightenOverflow,
      source,
      {},
      { measure: toyMeasurer() },
    );
    expect(all.output.overflowing.map((o) => o.slide)).toEqual([0, 1]);
  });

  test('a split lands in the right place when an earlier slide is also split', async () => {
    const source = [
      `## A\n\n${paragraphs(19)}`,
      `## B\n\n${paragraphs(9)}`,
    ].join('\n\n***\n\n');
    const result = await runSkillOnSource(
      tightenOverflow,
      source,
      {},
      { measure: toyMeasurer() },
    );
    expect(result.output.fixed.map((f) => [f.slide, f.remedy])).toEqual([
      [0, 'split'],
      [1, 'font-size'],
    ]);
    // Slide B is now the fourth slide, and carries the shrink.
    expect(result.deck.slides).toHaveLength(4);
    expect(result.deck.slides[3]!.frontmatter).toEqual({
      style: { 'font-size': '2.68%' },
    });
    expect(result.deck.slides[3]!.source.startsWith('## B')).toBe(true);
  });

  test('runSkill takes a parsed deck too', async () => {
    const result = await runSkill(
      tightenOverflow,
      parse('## T\n\nx'),
      {},
      { measure: toyMeasurer() },
    );
    expect(result.changes).toEqual([]);
  });

  test('rejects a minScale outside 0.3 to 1', async () => {
    await expect(
      runSkillOnSource(
        tightenOverflow,
        '## T',
        { minScale: 0.1 },
        { measure: toyMeasurer() },
      ),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });
});
