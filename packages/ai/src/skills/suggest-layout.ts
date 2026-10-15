/**
 * Suggest a layout for each slide from what it holds: a `variant` from the
 * theme's vocabulary and, where it helps, a `.columns` split. A slide that is
 * one blockquote is `statement`, one image is `media`, a lone heading is a
 * `section` (or the `title` on the first slide), and a slide that already has a
 * `.columns` block is `two-col`: those are read off the parsed blocks and need
 * no model. Only the slides left over go to the model, which chooses from the
 * theme's own variant names (the reply schema is built from them) and says
 * where a slide would split into two columns.
 *
 * Suggestions are always reported with a reason. The deck is only changed when
 * `apply` is set, and then only slide frontmatter (and the `.columns` wrapper
 * lines) is written, so a human can review the diff.
 */
import { inspectSlide } from '@emiljs/core';
import type { Deck, Slide, SlideBlock } from '@emiljs/core';
import { LAYOUT_VARIANTS } from '@emiljs/themes';
import { SkillError, requireModel } from '../skill.js';
import type { Skill, SkillContext } from '../skill.js';

export interface SuggestLayoutInput {
  /** 0-based slides to look at. Default: every slide. */
  slides?: number[];
  /** Write the suggestions into the deck. Default false: report only. */
  apply?: boolean;
}

export interface LayoutSuggestion {
  /** 0-based slide index. */
  slide: number;
  /** The variant to set. Absent when only a columns split is suggested. */
  variant?: string;
  /** Wrap the slide's body in two columns. */
  columns?: boolean;
  reason: string;
  /** Whether it came from the slide's own structure or from the model. */
  source: 'structure' | 'model';
}

export interface SuggestLayoutOutput {
  suggestions: LayoutSuggestion[];
  /** Whether the suggestions were written into the deck. */
  applied: boolean;
  /** Slides with no structural answer and no model to ask, so nothing was suggested for them. */
  undecided: number[];
  /** Choices from the model that were left out, with why. */
  rejected: { what: string; reason: string }[];
}

const isHidden = (slide: Slide): boolean => slide.frontmatter?.hidden === true;

const variantsOf = (slide: Slide): string[] => slide.config.variant ?? [];

// -- What the slide's own structure says --------------------------------------

interface Structural {
  variant: string;
  reason: string;
  /** Existing variants that already fit, so the slide is left alone. */
  fits: string[];
}

function structuralLayout(
  blocks: SlideBlock[],
  index: number,
): Structural | null {
  const [first] = blocks;
  if (!first) return null;

  if (blocks.length === 1) {
    if (first.kind === 'blockquote') {
      return {
        variant: 'statement',
        reason: 'The slide is one blockquote: a single claim.',
        fits: ['statement'],
      };
    }
    if (first.kind === 'image' || first.kind === 'figure') {
      return {
        variant: 'media',
        reason: 'The slide is one image.',
        fits: ['media'],
      };
    }
    if (first.kind === 'heading') {
      return index === 0 && first.level === 1
        ? {
            variant: 'title',
            reason: 'The first slide is only a heading.',
            fits: ['title', 'section'],
          }
        : {
            variant: 'section',
            reason: 'The slide is only a heading: a divider.',
            fits: ['section', 'title'],
          };
    }
  }

  if (
    index === 0 &&
    blocks.length === 2 &&
    first.kind === 'heading' &&
    first.level === 1 &&
    blocks[1]!.kind === 'paragraph'
  ) {
    return {
      variant: 'title',
      reason: 'The first slide is a heading and a subtitle line.',
      fits: ['title'],
    };
  }

  if (blocks.some((b) => b.kind === 'div' && b.classes.includes('columns'))) {
    return {
      variant: 'two-col',
      reason:
        'The slide already splits its content into columns, which the two-col variant gives its header and padding treatment.',
      fits: ['two-col'],
    };
  }
  return null;
}

// -- Wrapping a body in columns ----------------------------------------------

/**
 * Wrap the blocks from `splitAt` (an index into `blocks`) onwards in the second
 * column, and the blocks from the first non-heading block up to it in the first.
 * Headings at the top stay above the columns. Returns null when the slide does
 * not allow it: it already has a wrapper, or there is nothing to put in one of
 * the columns.
 */
export function wrapInColumns(
  source: string,
  blocks: SlideBlock[],
  splitAt: number,
): string | null {
  if (blocks.some((b) => b.kind === 'div')) return null;
  let start = 0;
  while (blocks[start]?.kind === 'heading') start++;
  if (start >= splitAt || splitAt >= blocks.length) return null;

  const lines = source.split('\n');
  const firstStart = blocks[start]!.startLine;
  const secondStart = blocks[splitAt]!.startLine;
  const end = blocks[blocks.length - 1]!.endLine;
  // Trim blank lines at the seams so the wrapper hugs the content.
  const trim = (a: number, b: number) => {
    let from = a;
    let to = b;
    while (from < to && lines[from]!.trim() === '') from++;
    while (to > from && lines[to - 1]!.trim() === '') to--;
    return lines.slice(from, to);
  };
  return [
    ...lines.slice(0, firstStart),
    ':::: {.columns}',
    '::: {.column}',
    ...trim(firstStart, secondStart),
    ':::',
    '',
    '::: {.column}',
    ...trim(secondStart, end),
    ':::',
    '::::',
    ...lines.slice(end),
  ].join('\n');
}

// -- Asking the model --------------------------------------------------------

interface Chosen {
  variant?: string;
  columnsAt?: number;
  reason: string;
}

const excerpt = (slide: Slide, limit = 160): string => {
  const text = inspectSlide(slide.source)
    .texts.map((t) => t.content)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > limit ? `${text.slice(0, limit)}...` : text;
};

async function askModel(
  deck: Deck,
  indexes: number[],
  ctx: SkillContext,
  rejected: SuggestLayoutOutput['rejected'],
): Promise<Map<number, Chosen>> {
  const model = requireModel(ctx);
  const variants = ctx.vocabulary?.variants ?? LAYOUT_VARIANTS;
  const inspected = new Map(
    indexes.map((i) => [i, inspectSlide(deck.slides[i]!.source)]),
  );

  const reply = await model.complete({
    system: [
      'You choose a layout for each slide of a presentation from what it holds. Reply with JSON only.',
      `Reply shape: { "slides": [{ "index": number, "variant": <variant>, "columnsAt"?: number, "reason": string }] }.`,
      `Variants: ${variants.join(', ')}.`,
      '"columnsAt" is the index in the slide\'s "blocks" list where a second column would start, for a slide whose body falls into two parallel groups (two short lists, text beside an image, a comparison). Leave it out otherwise. A leading heading stays above the columns.',
      'Use "content" for an ordinary heading with body text, and only name another variant when the content clearly calls for it. "reason" is one short sentence. Use only the variants above.',
    ].join('\n'),
    prompt: JSON.stringify({
      slides: indexes.map((index) => ({
        index,
        variant: variantsOf(deck.slides[index]!),
        blocks: inspected.get(index)!.blocks.map((b) => b.kind),
        text: excerpt(deck.slides[index]!),
      })),
    }),
    schema: {
      type: 'object',
      required: ['slides'],
      properties: {
        slides: {
          type: 'array',
          items: {
            type: 'object',
            required: ['index', 'variant', 'reason'],
            properties: {
              index: { type: 'integer', minimum: 0 },
              variant: { enum: [...variants] },
              columnsAt: { type: 'integer', minimum: 1 },
              reason: { type: 'string' },
            },
          },
        },
      },
    },
    signal: ctx.signal,
  });

  let raw: { slides?: Record<string, unknown>[] };
  try {
    raw = JSON.parse(
      reply
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, ''),
    ) as typeof raw;
  } catch {
    throw new SkillError('INVALID_INPUT', 'The model reply was not JSON.');
  }

  const chosen = new Map<number, Chosen>();
  const reject = (what: string, reason: string) =>
    rejected.push({ what, reason });
  for (const entry of Array.isArray(raw.slides) ? raw.slides : []) {
    const index = entry?.index;
    if (typeof index !== 'number' || !indexes.includes(index)) {
      reject(
        `slide ${JSON.stringify(index)}`,
        'not a slide that was asked about',
      );
      continue;
    }
    const pick: Chosen = {
      reason:
        typeof entry.reason === 'string'
          ? entry.reason.replace(/\s+/g, ' ').trim().slice(0, 200)
          : '',
    };
    if (typeof entry.variant === 'string' && variants.includes(entry.variant)) {
      pick.variant = entry.variant;
    } else if (entry.variant !== undefined) {
      reject(
        `variant ${JSON.stringify(entry.variant)}`,
        'not in the variant vocabulary',
      );
    }
    if (entry.columnsAt !== undefined) {
      const blocks = inspected.get(index)!.blocks;
      if (
        Number.isInteger(entry.columnsAt) &&
        wrapInColumns(
          deck.slides[index]!.source,
          blocks,
          entry.columnsAt as number,
        )
      ) {
        pick.columnsAt = entry.columnsAt as number;
      } else {
        reject(
          `columns at ${JSON.stringify(entry.columnsAt)} on slide ${index}`,
          'the slide cannot be split there',
        );
      }
    }
    if (pick.variant !== undefined || pick.columnsAt !== undefined) {
      chosen.set(index, pick);
    }
  }
  return chosen;
}

// -- The skill ---------------------------------------------------------------

export const suggestLayout: Skill<SuggestLayoutInput, SuggestLayoutOutput> = {
  name: 'suggest-layout',
  description:
    "Suggest a layout (a variant from the theme's vocabulary, and where it helps a two-column split) for each slide from its content, with a reason. Obvious cases are decided from the slide's structure; the rest need a model. Reports only, unless `apply` is set.",
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      slides: {
        type: 'array',
        items: { type: 'integer', minimum: 0 },
      },
      apply: { type: 'boolean' },
    },
  },

  async run(deck, input, ctx) {
    const indexes = input.slides ?? deck.slides.map((_, i) => i);
    for (const i of indexes) {
      if (i >= deck.slides.length) {
        throw new SkillError(
          'INVALID_INPUT',
          `Slide index ${i} is out of range: the deck has ${deck.slides.length} slides.`,
        );
      }
    }

    const rejected: SuggestLayoutOutput['rejected'] = [];
    const suggestions = new Map<number, LayoutSuggestion>();
    const columnsAt = new Map<number, number>();
    const open: number[] = [];

    for (const i of [...new Set(indexes)].sort((a, b) => a - b)) {
      const slide = deck.slides[i]!;
      if (isHidden(slide)) continue;
      const { blocks } = inspectSlide(slide.source);
      if (blocks.length === 0) continue;
      const found = structuralLayout(blocks, i);
      if (!found) {
        open.push(i);
        continue;
      }
      if (variantsOf(slide).some((v) => found.fits.includes(v))) continue;
      suggestions.set(i, {
        slide: i,
        variant: found.variant,
        reason: found.reason,
        source: 'structure',
      });
    }

    let undecided: number[] = [];
    if (open.length > 0) {
      if (ctx.model) {
        const chosen = await askModel(deck, open, ctx, rejected);
        for (const [i, pick] of chosen) {
          const current = variantsOf(deck.slides[i]!);
          // A slide with no variant is already an ordinary (content) slide.
          const same =
            pick.variant === undefined ||
            current.includes(pick.variant) ||
            (pick.variant === 'content' && current.length === 0);
          if (same && pick.columnsAt === undefined) continue;
          const suggestion: LayoutSuggestion = {
            slide: i,
            reason: pick.reason || 'Suggested by the model.',
            source: 'model',
          };
          if (!same) suggestion.variant = pick.variant;
          if (pick.columnsAt !== undefined) {
            suggestion.columns = true;
            columnsAt.set(i, pick.columnsAt);
          }
          suggestions.set(i, suggestion);
        }
      } else {
        undecided = open;
      }
    }

    const ordered = [...suggestions.values()].sort((a, b) => a.slide - b.slide);
    if (!input.apply || ordered.length === 0) {
      return {
        deck,
        output: { suggestions: ordered, applied: false, undecided, rejected },
      };
    }

    const slides = deck.slides.map((slide, i) => {
      const suggestion = suggestions.get(i);
      if (!suggestion) return slide;
      const next: Slide = { ...slide };
      if (suggestion.variant !== undefined) {
        next.frontmatter = {
          ...slide.frontmatter,
          variant: [suggestion.variant],
        };
      }
      const at = columnsAt.get(i);
      if (at !== undefined) {
        const wrapped = wrapInColumns(
          slide.source,
          inspectSlide(slide.source).blocks,
          at,
        );
        if (wrapped !== null) next.source = wrapped;
      }
      return next;
    });

    return {
      deck: { ...deck, slides },
      output: { suggestions: ordered, applied: true, undecided, rejected },
    };
  },
};
