/**
 * Restyle a deck through the vocabulary: set the theme, document and slide
 * `style:` tokens, and slide `variant` and `class`, and nothing else. Never
 * raw CSS. The changes can be given directly or described in words, in which
 * case the model chooses from the theme's own names (the reply schema is
 * built from them) and anything it makes up is dropped and reported.
 */
import type { Deck } from '@emiljs/core';
import {
  BUNDLED_THEMES,
  CLASSES,
  LAYOUT_VARIANTS,
  TOKEN_DEFS,
  TOKENS,
} from '@emiljs/themes';
import { SkillError, requireModel } from '../skill.js';
import type { Skill, SkillContext } from '../skill.js';

type Names = string | string[];
type TokenValue = string | number;

export interface SlideStylePatch {
  /** 0-based slide index. */
  slide: number;
  /** Replaces the slide's variant(s). */
  variant?: Names;
  /** Replaces the slide's class list. */
  class?: Names;
  /** Merged into the slide's `style:` tokens. */
  style?: Record<string, TokenValue>;
}

export interface RestyleInput {
  /** What to change, in words. Needs a model, which picks from the theme's vocabulary. */
  instruction?: string;
  /** The document `theme`: a bundled name, a local path, a package, or a list that layers them. */
  theme?: Names;
  /** Merged into the document's `style:` tokens. */
  style?: Record<string, TokenValue>;
  /** Per-slide changes. */
  slides?: SlideStylePatch[];
}

export interface RestyleOutput {
  /** Whether the document's `theme` or `style:` changed. */
  document: boolean;
  /** The slides whose frontmatter changed. */
  slides: number[];
  /** Choices from the model that were left out, with why. Always empty for explicit input. */
  rejected: { what: string; reason: string }[];
}

const list = (value: Names | undefined): string[] | undefined =>
  value === undefined ? undefined : Array.isArray(value) ? value : [value];

/**
 * A token value the model may set: a colour, length, font stack or number. It
 * keeps out anything that could end the declaration or reach for a resource.
 * (Core refuses unsafe values too; this keeps a bad reply from failing the
 * whole skill instead of being dropped.)
 */
const SAFE_VALUE = /^[\w\s#.,%()'"+/-]{1,100}$/;
const safeValue = (v: string): boolean =>
  SAFE_VALUE.test(v) && !/url\(|expression|@import|javascript:/i.test(v);

// -- Asking the model for a plan ---------------------------------------------

interface Plan {
  theme?: Names;
  style: Record<string, TokenValue>;
  slides: Map<number, SlideStylePatch>;
}

function headingOf(source: string): string {
  const m = /^#{1,6}\s+(.+?)\s*(?:\{[^{}]*\})?$/m.exec(source);
  return m?.[1] ?? '';
}

async function planFromInstruction(
  deck: Deck,
  instruction: string,
  ctx: SkillContext,
  rejected: RestyleOutput['rejected'],
): Promise<Plan> {
  const model = requireModel(ctx);
  const tokens = ctx.vocabulary?.tokens ?? TOKENS;
  const classes = ctx.vocabulary?.classes ?? CLASSES;
  const variants = ctx.vocabulary?.variants ?? LAYOUT_VARIANTS;
  const group = new Map(TOKEN_DEFS.map((t) => [t.name, t.group]));

  const reply = await model.complete({
    system: [
      'You restyle a presentation by choosing from a fixed vocabulary. Reply with JSON only.',
      `Reply shape: { "theme"?: one of ${JSON.stringify(BUNDLED_THEMES)}, "style"?: { <token>: <value> }, "slides"?: [{ "index": number, "variant"?: <variant>, "class"?: [<class>] }] }.`,
      `Style tokens (set at the deck level to change every slide): ${tokens.map((t) => (group.has(t) ? `${t} (${group.get(t)})` : t)).join(', ')}.`,
      `Variants: ${variants.join(', ')}. Classes: ${classes.join(', ')}.`,
      'Token values are CSS colours (#rrggbb), lengths (2%, 1.2em) or font stacks. Prefer changing the deck-level style over many slides. Change only what the instruction asks for. Use only the names above.',
    ].join('\n'),
    prompt: JSON.stringify({
      instruction,
      theme: deck.frontmatter.theme ?? null,
      style: deck.frontmatter.style ?? {},
      slides: deck.slides.map((s, index) => ({
        index,
        heading: headingOf(s.source),
        variant: s.config.variant,
        class: s.config.class,
      })),
    }),
    schema: {
      type: 'object',
      properties: {
        theme: { enum: [...BUNDLED_THEMES] },
        style: {
          type: 'object',
          propertyNames: { enum: [...tokens] },
          additionalProperties: { type: 'string' },
        },
        slides: {
          type: 'array',
          items: {
            type: 'object',
            required: ['index'],
            properties: {
              index: { type: 'integer', minimum: 0 },
              variant: { enum: [...variants] },
              class: { type: 'array', items: { enum: [...classes] } },
            },
          },
        },
      },
    },
    signal: ctx.signal,
  });

  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(
      reply
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, ''),
    ) as Record<string, unknown>;
  } catch {
    throw new SkillError('INVALID_INPUT', 'The model reply was not JSON.');
  }

  const plan: Plan = { style: {}, slides: new Map() };
  const reject = (what: string, reason: string) =>
    rejected.push({ what, reason });
  const known = (kind: string, name: unknown, allowed: readonly string[]) =>
    typeof name === 'string' && allowed.includes(name)
      ? true
      : (reject(
          `${kind} ${JSON.stringify(name)}`,
          `not in the ${kind} vocabulary`,
        ),
        false);

  if (raw.theme !== undefined && known('theme', raw.theme, BUNDLED_THEMES)) {
    plan.theme = raw.theme as string;
  }
  for (const [token, value] of Object.entries(
    (raw.style as Record<string, unknown> | undefined) ?? {},
  )) {
    if (!known('token', token, tokens)) continue;
    if (typeof value === 'string' && safeValue(value))
      plan.style[token] = value;
    else
      reject(
        `${token}: ${JSON.stringify(value)}`,
        'not a plain colour, length or font value',
      );
  }
  for (const entry of (raw.slides as Record<string, unknown>[] | undefined) ??
    []) {
    const index = entry?.index;
    if (
      !Number.isInteger(index) ||
      (index as number) < 0 ||
      (index as number) >= deck.slides.length
    ) {
      reject(`slide ${JSON.stringify(index)}`, 'no such slide');
      continue;
    }
    const patch: SlideStylePatch = { slide: index as number };
    if (
      entry.variant !== undefined &&
      known('variant', entry.variant, variants)
    ) {
      patch.variant = entry.variant as string;
    }
    if (Array.isArray(entry.class)) {
      const ok = entry.class.filter((c) =>
        known('class', c, classes),
      ) as string[];
      if (ok.length > 0) patch.class = ok;
    }
    if (patch.variant !== undefined || patch.class !== undefined) {
      plan.slides.set(patch.slide, patch);
    }
  }
  return plan;
}

// -- The skill ---------------------------------------------------------------

export const restyle: Skill<RestyleInput, RestyleOutput> = {
  name: 'restyle',
  description:
    "Restyle a deck with the theme vocabulary only: set the theme, deck and slide style tokens, and slide variants and classes. Give the changes directly, or describe them in words and let the model choose from the theme's names.",
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      instruction: { type: 'string', minLength: 1 },
      theme: {
        anyOf: [
          { type: 'string' },
          { type: 'array', items: { type: 'string' } },
        ],
      },
      style: {
        type: 'object',
        additionalProperties: { type: ['string', 'number'] },
      },
      slides: {
        type: 'array',
        items: {
          type: 'object',
          required: ['slide'],
          additionalProperties: false,
          properties: {
            slide: { type: 'integer', minimum: 0 },
            variant: {
              anyOf: [
                { type: 'string' },
                { type: 'array', items: { type: 'string' } },
              ],
            },
            class: {
              anyOf: [
                { type: 'string' },
                { type: 'array', items: { type: 'string' } },
              ],
            },
            style: {
              type: 'object',
              additionalProperties: { type: ['string', 'number'] },
            },
          },
        },
      },
    },
  },

  async run(deck, input, ctx) {
    const rejected: RestyleOutput['rejected'] = [];

    const planned: Plan = input.instruction
      ? await planFromInstruction(deck, input.instruction, ctx, rejected)
      : { style: {}, slides: new Map() };

    // Explicit input wins over what the model chose.
    const theme = input.theme ?? planned.theme;
    const style = { ...planned.style, ...input.style };
    const patches = new Map(planned.slides);
    for (const patch of input.slides ?? []) {
      if (patch.slide >= deck.slides.length) {
        throw new SkillError(
          'INVALID_INPUT',
          `Slide index ${patch.slide} is out of range: the deck has ${deck.slides.length} slides.`,
        );
      }
      patches.set(patch.slide, { ...patches.get(patch.slide), ...patch });
    }

    if (
      theme === undefined &&
      Object.keys(style).length === 0 &&
      patches.size === 0
    ) {
      if (input.instruction) {
        return {
          deck,
          output: { document: false, slides: [], rejected },
        };
      }
      throw new SkillError(
        'INVALID_INPUT',
        'Nothing to change: give an instruction, a theme, style tokens or slide changes.',
      );
    }

    const doc = { ...deck.frontmatter };
    if (theme !== undefined) doc.theme = theme;
    if (Object.keys(style).length > 0) doc.style = { ...doc.style, ...style };

    const changed: number[] = [];
    const slides = deck.slides.map((slide, i) => {
      const patch = patches.get(i);
      if (!patch) return slide;
      const frontmatter: Record<string, unknown> = { ...slide.frontmatter };
      if (patch.variant !== undefined)
        frontmatter.variant = list(patch.variant);
      if (patch.class !== undefined) frontmatter.class = list(patch.class);
      if (patch.style) {
        frontmatter.style = {
          ...(frontmatter.style as Record<string, unknown> | undefined),
          ...patch.style,
        };
      }
      changed.push(i);
      return { ...slide, frontmatter };
    });

    return {
      deck: { ...deck, frontmatter: doc, slides },
      output: {
        document: theme !== undefined || Object.keys(style).length > 0,
        slides: changed,
        rejected,
      },
    };
  },
};
