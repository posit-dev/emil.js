/**
 * Draft a deck from an outline. The model does not write Markdown: it fills in
 * a small structure (a layout from the theme's vocabulary, a title, bullets,
 * columns, a quote, an image to come) and this skill composes the Markdown
 * from it. Every slide therefore has valid syntax and uses only the layouts
 * the theme names, whatever the model says, and the model has no way to
 * inject attributes, raw HTML or extra slides into a field.
 *
 * Images are never invented: a slide that wants one gets an unfilled picture
 * placeholder (SPEC A26) whose alt text says what belongs there, for the
 * author to fill in.
 */
import { blockAnchors } from '@emiljs/core';
import type { Deck, Slide } from '@emiljs/core';
import { LAYOUT_VARIANTS } from '@emiljs/themes';
import { SkillError, requireModel } from '../skill.js';
import type { Skill, SkillContext } from '../skill.js';
import { protect } from './translate-text.js';

export interface DraftInput {
  /** The outline: notes, a bullet list, a paragraph of what the talk covers. */
  outline: string;
  /** At most this many slides. */
  slides?: number;
  /** Who the talk is for, as a hint to the model. */
  audience?: string;
  /** BCP-47 tag. Sets the deck language when the deck has none. */
  lang?: string;
}

export interface DraftOutput {
  /** How many slides were added. */
  added: number;
  /** Index of the first added slide. */
  first: number;
  /** Slides in the reply that were left out, with why. */
  dropped: { reason: string }[];
}

interface DraftColumn {
  heading?: string;
  text?: string;
  bullets?: string[];
}

interface DraftSlide {
  layout?: string;
  title?: string;
  subtitle?: string;
  text?: string;
  bullets?: string[];
  columns?: DraftColumn[];
  quote?: { text?: string; attribution?: string };
  image?: { description?: string };
}

interface DraftReply {
  title?: string;
  slides?: DraftSlide[];
}

const LAYOUT_GUIDE: Record<string, string> = {
  title: 'the opening slide: title and subtitle',
  section: 'a divider between parts: title only',
  content: 'ordinary content: title, optional text, optional bullets',
  statement: 'one big claim: quote.text, optional quote.attribution',
  media: 'an image-led slide: image.description',
};

/**
 * A draft layout that is a `.columns` split rather than a theme variant, so it
 * is always on offer and never written as a `variant`.
 */
const COLUMNS_LAYOUT = 'columns';
const COLUMNS_GUIDE =
  'two side-by-side columns: title and columns (exactly two)';

// -- Keeping a field a field -------------------------------------------------

/** A line that Markdown would read as a block of its own if it came first. */
const BLOCK_START =
  /^(#{1,6}\s|[>+*-]\s|\d+[.)]\s|:{3,}|`{3,}|~{3,}|\*{3,}|-{3,}|={3,}|\|)/;

/**
 * One line of inline text from the model, made safe to place in a slide: no
 * line breaks, no `{...}` attribute spans (which would style the block with
 * names nobody checked) and no raw HTML tags, and not able to start a block
 * of its own. Code, math, links and the rest of the inline Markdown stay.
 */
export function cleanInline(text: unknown): string {
  if (typeof text !== 'string') return '';
  const flat = text.replace(/\s+/g, ' ').trim();
  const p = protect(flat);
  // Swap every protected span back, except the two kinds that must not get in.
  const out = p.text
    .replace(/⟦(\d+)⟧/g, (_, n: string) => {
      const raw = p.slots[Number(n) - 1]!;
      // An attribute span, or the open or close half of one split around a
      // placeholder prompt; or an HTML tag.
      const attribute =
        raw.startsWith('{') || (raw.endsWith('}') && !/^[`$]/.test(raw));
      return attribute || /^<\/?[A-Za-z]/.test(raw) ? '' : raw;
    })
    .replace(/\s+/g, ' ')
    .trim();
  return BLOCK_START.test(out) ? `\\${out}` : out;
}

const lines = (items: unknown): string[] =>
  Array.isArray(items) ? items.map(cleanInline).filter(Boolean) : [];

const bulletList = (items: unknown): string =>
  lines(items)
    .map((b) => `- ${b}`)
    .join('\n');

const PLACEHOLDER = 'Click to add a picture';

function imagePlaceholder(description: string): string {
  // Alt text lives in `[...]`, so keep brackets out of it.
  const alt = description.replace(/[[\]\\]/g, '');
  return `![${alt}](){placeholder="${PLACEHOLDER}"}`;
}

// -- Composing a slide -------------------------------------------------------

interface Composed {
  frontmatter: Record<string, unknown> | null;
  source: string;
}

function compose(
  slide: DraftSlide,
  variants: readonly string[],
): Composed | null {
  const wanted = typeof slide.layout === 'string' ? slide.layout : 'content';
  const layout =
    wanted === COLUMNS_LAYOUT || variants.includes(wanted) ? wanted : 'content';
  const title = cleanInline(slide.title);
  const subtitle = cleanInline(slide.subtitle);
  const text = cleanInline(slide.text);
  const bullets = bulletList(slide.bullets);
  const image = cleanInline(slide.image?.description);

  const blocks: string[] = [];
  let shape = layout;

  if (layout === 'title') {
    if (!title) return null;
    blocks.push(subtitle ? `# ${title}\n${subtitle}` : `# ${title}`);
  } else if (layout === 'section') {
    if (!title) return null;
    blocks.push(`# ${title}`);
  } else if (layout === 'statement') {
    const claim = cleanInline(slide.quote?.text) || text || title;
    if (!claim) return null;
    const by = cleanInline(slide.quote?.attribution);
    blocks.push(by ? `> ${claim}\n>\n> -- ${by}` : `> ${claim}`);
  } else if (layout === 'media') {
    const described = image || title;
    if (!described) return null;
    blocks.push(imagePlaceholder(described));
  } else if (
    layout === COLUMNS_LAYOUT &&
    Array.isArray(slide.columns) &&
    slide.columns.length >= 2
  ) {
    if (title) blocks.push(`## ${title}`);
    const columns = slide.columns.slice(0, 2).map((column) => {
      const parts = [
        cleanInline(column.heading) && `### ${cleanInline(column.heading)}`,
        cleanInline(column.text),
        bulletList(column.bullets),
      ].filter(Boolean);
      return `::: {.column}\n${parts.join('\n\n')}\n:::`;
    });
    blocks.push(`:::: {.columns}\n${columns.join('\n\n')}\n::::`);
  } else {
    // `content`, a variant the theme defines that has no shape of its own, and
    // a columns reply that did not bring two columns.
    shape = layout === COLUMNS_LAYOUT ? 'content' : layout;
    if (title) blocks.push(`## ${title}`);
    if (text) blocks.push(text);
    if (bullets) blocks.push(bullets);
  }

  // An image asked for on a slide whose layout is not `media`.
  if (image && layout !== 'media') blocks.push(imagePlaceholder(image));

  const source = blocks.join('\n\n');
  if (source.trim() === '') return null;
  return {
    frontmatter:
      shape === 'content' || shape === COLUMNS_LAYOUT
        ? null
        : { variant: shape },
    source,
  };
}

// -- The model part ----------------------------------------------------------

const SYSTEM = (variants: readonly string[]) =>
  [
    'You turn an outline into a first-draft slide deck.',
    'Reply with JSON only: { "title": string, "slides": [...] }. Each slide has a "layout" and the fields that layout uses.',
    'Layouts you may use:',
    ...variants.map((v) => `- ${v}: ${LAYOUT_GUIDE[v] ?? 'like content'}`),
    `- ${COLUMNS_LAYOUT}: ${COLUMNS_GUIDE}`,
    'Fields: title, subtitle, text (one short paragraph), bullets (short phrases, at most 5), columns ([{heading, text, bullets}], exactly two for the columns layout), quote {text, attribution}, image {description}.',
    'Write short slide text, not paragraphs. Start with a title slide, use section slides for parts, and do not put more than one idea on a slide.',
    'Describe an image only where one would help, in image.description. Do not invent file names or links.',
    'Plain text only in every field, with no Markdown headings, no HTML and no braces.',
  ].join('\n');

function replySchema(variants: readonly string[]): object {
  const text = { type: 'string' };
  const list = { type: 'array', items: text };
  return {
    type: 'object',
    required: ['slides'],
    properties: {
      title: text,
      slides: {
        type: 'array',
        items: {
          type: 'object',
          required: ['layout'],
          properties: {
            layout: { enum: [...variants, COLUMNS_LAYOUT] },
            title: text,
            subtitle: text,
            text,
            bullets: list,
            columns: {
              type: 'array',
              items: {
                type: 'object',
                properties: { heading: text, text, bullets: list },
              },
            },
            quote: {
              type: 'object',
              properties: { text, attribution: text },
            },
            image: { type: 'object', properties: { description: text } },
          },
        },
      },
    },
  };
}

function parseReply(reply: string): DraftReply {
  const text = reply
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new SkillError('INVALID_INPUT', 'The model reply was not JSON.');
  }
  const slides = (value as DraftReply | null)?.slides;
  if (!Array.isArray(slides)) {
    throw new SkillError(
      'INVALID_INPUT',
      'The model reply had no "slides" array.',
    );
  }
  return value as DraftReply;
}

const isBlank = (deck: Deck): boolean =>
  deck.slides.every((s) => s.source.trim() === '' && !s.frontmatter);

export const draftFromOutline: Skill<DraftInput, DraftOutput> = {
  name: 'draft-from-outline',
  description:
    'Turn an outline into a first-draft deck: slides with layouts from the theme vocabulary, titles, bullets, columns and picture placeholders, added after the slides already there (or replacing an empty deck).',
  inputSchema: {
    type: 'object',
    required: ['outline'],
    additionalProperties: false,
    properties: {
      outline: { type: 'string', minLength: 1 },
      slides: { type: 'integer', minimum: 1 },
      audience: { type: 'string' },
      lang: { type: 'string', pattern: '^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$' },
    },
  },

  async run(deck, input, ctx: SkillContext) {
    const model = requireModel(ctx);
    const variants = ctx.vocabulary?.variants ?? LAYOUT_VARIANTS;

    const reply = parseReply(
      await model.complete({
        system: SYSTEM(variants),
        prompt: JSON.stringify({
          outline: input.outline,
          ...(input.slides ? { maxSlides: input.slides } : {}),
          ...(input.audience ? { audience: input.audience } : {}),
          ...(input.lang ? { language: input.lang } : {}),
        }),
        schema: replySchema(variants),
        signal: ctx.signal,
      }),
    );

    const dropped: { reason: string }[] = [];
    const composed: Composed[] = [];
    for (const [i, slide] of reply.slides!.entries()) {
      if (input.slides && composed.length >= input.slides) {
        dropped.push({
          reason: `Slide ${i + 1} is past the ${input.slides} slide limit.`,
        });
        continue;
      }
      const result =
        slide && typeof slide === 'object' ? compose(slide, variants) : null;
      if (result) composed.push(result);
      else dropped.push({ reason: `Slide ${i + 1} had nothing to show.` });
    }
    if (composed.length === 0) {
      throw new SkillError(
        'INVALID_INPUT',
        'The model reply had no usable slides.',
      );
    }

    const fresh: Slide[] = composed.map((c) => ({
      id: '',
      config: { class: [], variant: [] },
      source: c.source,
      frontmatter: c.frontmatter,
      blocks: blockAnchors(c.source),
    }));

    const blank = isBlank(deck);
    const frontmatter = { ...deck.frontmatter };
    const title = cleanInline(reply.title);
    if (title && !frontmatter.title) frontmatter.title = title;
    if (input.lang && !frontmatter.lang) frontmatter.lang = input.lang;

    return {
      deck: {
        ...deck,
        frontmatter,
        slides: blank ? fresh : [...deck.slides, ...fresh],
      },
      output: {
        added: fresh.length,
        first: blank ? 0 : deck.slides.length,
        dropped,
      },
    };
  },
};
