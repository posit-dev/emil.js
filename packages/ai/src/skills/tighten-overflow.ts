/**
 * Fix slides whose content runs past the fixed canvas (DESIGN 5.2). The canvas
 * is a hard box and overflow is clipped, so content past its bottom is lost
 * in the slide, in print and in export.
 *
 * The remedies are ordered, smallest change first:
 *
 * 1. shrink the slide's `font-size` token, by the least that fits and no
 *    further than `minScale`, since type below that stops being readable from
 *    the back of a room;
 * 2. otherwise split the slide, at a block boundary or between list items,
 *    into as few slides as fit, repeating a leading heading on each.
 *
 * What would fit is worked out arithmetically from one measurement per round
 * (`measure.ts`, `fit.ts`): the browser is asked once, not once per candidate.
 * Because that arithmetic is a model of the browser, the result is measured
 * again, and a shrink that did not quite fit is tightened and tried once more.
 */
import { blockAnchors, inspectSlide, parse, serialize } from '@emiljs/core';
import type { Deck, Slide } from '@emiljs/core';
import {
  fontSizeToken,
  isOverflowing,
  largestScale,
  overflowOf,
  planCuts,
} from '../fit.js';
import type { Cut, Heading } from '../fit.js';
import type { SlideMetrics } from '../measure.js';
import { requireMeasurer } from '../skill.js';
import type { Skill } from '../skill.js';

export interface TightenInput {
  /** Limit to these 0-based slides. Default: every slide. */
  slides?: number[];
  /** The smallest font scale to shrink to, 0.3 to 1. Default 0.75. */
  minScale?: number;
  /** Allow splitting a slide when shrinking is not enough. Default true. */
  split?: boolean;
}

export type TightenFix =
  | { slide: number; remedy: 'font-size'; fontSize: string }
  | { slide: number; remedy: 'split'; into: number };

export interface TightenOutput {
  /** The slides that overflowed, with by how many canvas px. */
  overflowing: { slide: number; over: number }[];
  fixed: TightenFix[];
  /** Overflowing slides that could not be fixed, with why. */
  unresolved: { slide: number; reason: string }[];
}

// -- Where a slide can be cut ------------------------------------------------

interface SplitPlan {
  /** Source lines the second and later pieces start at. */
  lines: number[];
  /** Source lines of the heading repeated on each later piece. */
  heading: [number, number] | null;
}

function cutsFor(
  source: string,
  m: SlideMetrics,
): { cuts: Cut[]; heading: (Heading & { lines: [number, number] }) | null } {
  const anchors = new Map(blockAnchors(source).map((b) => [b.anchor, b]));
  const { listItems } = inspectSlide(source);
  const flow = m.blocks;

  const first = flow[0];
  const firstSource = first && anchors.get(first.anchor);
  const heading =
    first && firstSource && /^H[1-6]$/.test(first.tag)
      ? {
          height: first.bottom - first.top,
          gap: flow[1] ? flow[1].top - first.bottom : 0,
          lines: [firstSource.startLine, firstSource.endLine] as [
            number,
            number,
          ],
        }
      : null;

  const cuts: Cut[] = [];
  flow.forEach((block, i) => {
    const src = anchors.get(block.anchor);
    if (!src) return;
    // The first block cannot start a cut, and a heading cannot be left alone on a piece.
    if (i >= (heading ? 2 : 1)) {
      cuts.push({
        line: src.startLine,
        top: block.top,
        prevBottom: flow[i - 1]!.bottom,
      });
    }
    const items = listItems.filter((item) => item.anchor === block.anchor);
    if (block.items && block.items.length === items.length) {
      for (let n = 1; n < items.length; n++) {
        cuts.push({
          line: items[n]!.startLine,
          top: block.items[n]!.top,
          prevBottom: block.items[n - 1]!.bottom,
        });
      }
    }
  });
  cuts.sort((a, b) => a.line - b.line || a.top - b.top);
  return { cuts, heading };
}

function trimBlank(lines: string[]): string[] {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start]!.trim() === '') start++;
  while (end > start && lines[end - 1]!.trim() === '') end--;
  return lines.slice(start, end);
}

function splitSource(source: string, plan: SplitPlan): string[] {
  const lines = source.split('\n');
  const bounds = [0, ...plan.lines, lines.length];
  return bounds.slice(0, -1).map((start, i) => {
    const body = lines.slice(start, bounds[i + 1]);
    const piece =
      i > 0 && plan.heading
        ? [...lines.slice(plan.heading[0], plan.heading[1]), '', ...body]
        : body;
    return trimBlank(piece).join('\n');
  });
}

// -- Applying a plan ---------------------------------------------------------

type Plan = { kind: 'shrink'; k: number } | { kind: 'split'; split: SplitPlan };

/** The deck with the plans applied, and where each original slide ended up. */
function build(
  deck: Deck,
  plans: ReadonlyMap<number, Plan>,
  before: readonly SlideMetrics[],
): { deck: Deck; first: number[]; origin: number[] } {
  const slides: Slide[] = [];
  const first: number[] = [];
  const origin: number[] = [];
  deck.slides.forEach((slide, i) => {
    first.push(slides.length);
    const plan = plans.get(i);
    if (plan?.kind === 'shrink') {
      const style = {
        ...(slide.frontmatter?.style as Record<string, unknown> | undefined),
        'font-size': fontSizeToken(before[i]!, plan.k),
      };
      slides.push({ ...slide, frontmatter: { ...slide.frontmatter, style } });
      origin.push(i);
    } else if (plan?.kind === 'split') {
      for (const source of splitSource(slide.source, plan.split)) {
        const frontmatter = slide.frontmatter ? { ...slide.frontmatter } : null;
        delete frontmatter?.['layout-name'];
        slides.push({
          ...slide,
          source,
          frontmatter,
          blocks: blockAnchors(source),
        });
        origin.push(i);
      }
    } else {
      slides.push(slide);
      origin.push(i);
    }
  });
  // The emitter reads each slide's resolved config, not its raw frontmatter, so
  // go through the serialized form, as `runSkill` will, before measuring.
  return { deck: parse(serialize({ ...deck, slides })), first, origin };
}

const STEP_DOWN = 0.94;

export const tightenOverflow: Skill<TightenInput, TightenOutput> = {
  name: 'tighten-overflow',
  description:
    'Fix slides whose content overflows the fixed canvas: shrink the slide font size by the least that fits (down to a floor), otherwise split the slide into as few as fit. Measures the layout in a browser through ctx.measure.',
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      slides: { type: 'array', items: { type: 'integer', minimum: 0 } },
      minScale: { type: 'number', minimum: 0.3, maximum: 1 },
      split: { type: 'boolean' },
    },
  },

  async run(deck, input, ctx) {
    const measurer = requireMeasurer(ctx);
    const minScale = input.minScale ?? 0.75;
    const allowSplit = input.split !== false;
    const scope = input.slides ? new Set(input.slides) : null;

    const before = await measurer.measure(deck);
    const flagged = before
      .map((_, i) => i)
      .filter((i) => (!scope || scope.has(i)) && isOverflowing(before[i]!));
    const overflowing = flagged.map((slide) => ({
      slide,
      over: Math.round(overflowOf(before[slide]!)),
    }));
    if (flagged.length === 0) {
      return { deck, output: { overflowing, fixed: [], unresolved: [] } };
    }

    const plans = new Map<number, Plan>();
    const unresolved = new Map<number, string>();

    const toSplit = (i: number, why: string) => {
      plans.delete(i);
      if (!allowSplit) {
        unresolved.set(i, `${why} Splitting is turned off.`);
        return;
      }
      const m = before[i]!;
      const { cuts, heading } = cutsFor(deck.slides[i]!.source, m);
      const chosen = planCuts(m, cuts, heading);
      if (!chosen) {
        unresolved.set(
          i,
          `${why} It cannot be split either: a single block or image is taller than the slide.`,
        );
        return;
      }
      plans.set(i, {
        kind: 'split',
        split: {
          lines: chosen.map((c) => cuts[c]!.line),
          heading: heading ? heading.lines : null,
        },
      });
    };

    for (const i of flagged) {
      const k = largestScale(before[i]!, { min: minScale });
      if (k !== null) plans.set(i, { kind: 'shrink', k });
      else
        toSplit(
          i,
          `It does not fit even at ${Math.round(minScale * 100)}% of its font size.`,
        );
    }

    // The arithmetic is a model of the browser: check the shrinks, and tighten any that fell short.
    for (let round = 0; round < 2; round++) {
      const shrinks = new Map(
        [...plans].filter(([, p]) => p.kind === 'shrink'),
      );
      if (shrinks.size === 0) break;
      const trial = build(deck, shrinks, before);
      const measured = await measurer.measure(trial.deck);
      let tightened = false;
      for (const [i, plan] of shrinks) {
        if (
          plan.kind !== 'shrink' ||
          !isOverflowing(measured[trial.first[i]!]!)
        )
          continue;
        const k = Math.round(plan.k * STEP_DOWN * 100) / 100;
        if (k >= minScale) plans.set(i, { kind: 'shrink', k });
        else
          toSplit(
            i,
            `It still overflowed at ${Math.round(plan.k * 100)}% of its font size.`,
          );
        tightened = true;
      }
      if (!tightened) break;
    }

    const built = build(deck, plans, before);
    const after = await measurer.measure(built.deck);
    const stillOver = (i: number): boolean => {
      const start = built.first[i]!;
      const end = built.first[i + 1] ?? built.deck.slides.length;
      return after.slice(start, end).some(isOverflowing);
    };

    const fixed: TightenFix[] = [];
    for (const [slide, plan] of [...plans].sort((a, b) => a[0] - b[0])) {
      if (stillOver(slide)) {
        unresolved.set(
          slide,
          'It still overflows after the change, so the change is kept but is not enough.',
        );
      } else if (plan.kind === 'shrink') {
        fixed.push({
          slide,
          remedy: 'font-size',
          fontSize: fontSizeToken(before[slide]!, plan.k),
        });
      } else {
        fixed.push({
          slide,
          remedy: 'split',
          into: plan.split.lines.length + 1,
        });
      }
    }

    return {
      deck: built.deck,
      output: {
        overflowing,
        fixed,
        unresolved: [...unresolved]
          .sort((a, b) => a[0] - b[0])
          .map(([slide, reason]) => ({ slide, reason })),
      },
    };
  },
};
