/**
 * The accessibility skill (the wedge, DESIGN 1). The static artifact is already
 * accessible by construction; this finds and repairs what an author or another
 * tool got wrong in the Markdown: missing or filename-like alt text, heading
 * levels that skip, and a source order that reads differently from the visual
 * order of absolutely positioned blocks.
 *
 * Everything is found deterministically through `@emiljs/core`'s parser
 * (`inspectSlide`), and only the alt text itself comes from the model. Heading
 * and reading-order repairs need no model at all.
 */
import { blockAnchors, inspectSlide, moveBlock } from '@emiljs/core';
import type { Deck, Slide, SlideImage } from '@emiljs/core';
import type { Skill, SkillContext } from '../skill.js';

export type A11yRule =
  | 'image-alt'
  | 'image-alt-filename'
  | 'image-alt-redundant'
  | 'heading-order'
  | 'slide-no-heading'
  | 'reading-order';

export interface A11yFinding {
  rule: A11yRule;
  /** 0-based slide index. */
  slide: number;
  /** For image and heading rules: the n-th image or heading on the slide (0-based). */
  ordinal?: number;
  message: string;
  /** Whether `a11y-repair` has an automatic repair for this finding. */
  fixable: boolean;
}

// -- Detectors ---------------------------------------------------------------

const FILE_LIKE = /^\S+\.(png|jpe?g|gif|svg|webp|avif|bmp|tiff?)$/i;
const REDUNDANT_PREFIX = /^(an? )?(image|picture|photo|graphic)( of|:)\b/i;

function basename(src: string): string {
  const name = src.split(/[?#]/)[0]!.split('/').pop() ?? '';
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

type AltProblem = 'image-alt' | 'image-alt-filename' | 'image-alt-redundant';

function altProblem(image: SlideImage): AltProblem | null {
  if (image.src === '') return null; // an unfilled placeholder: its alt is the prompt
  const alt = image.alt.trim();
  if (alt === '') return 'image-alt';
  if (FILE_LIKE.test(alt) || alt === basename(image.src)) {
    return 'image-alt-filename';
  }
  if (REDUNDANT_PREFIX.test(alt)) return 'image-alt-redundant';
  return null;
}

const ALT_MESSAGES: Record<AltProblem, string> = {
  'image-alt': 'Image has no alt text.',
  'image-alt-filename':
    'Alt text is a file name, which says nothing about the image.',
  'image-alt-redundant':
    'Alt text starts with "image of" or similar: screen readers already announce an image.',
};

const isHidden = (slide: Slide): boolean => slide.frontmatter?.hidden === true;

interface HeadingFix {
  slide: number;
  ordinal: number;
  from: number;
  to: number;
  setext: boolean;
}

/**
 * Heading levels may only go down one at a time, counted across the whole
 * deck because the slides are one page to a screen reader (and to axe). A
 * jump is repaired to the previous level plus one; later headings are then
 * compared against the repaired level, so a run like h1, h4, h5 becomes
 * h1, h2, h3 and keeps its relative structure.
 */
function planHeadingFixes(deck: Deck): HeadingFix[] {
  const fixes: HeadingFix[] = [];
  let previous = 0;
  deck.slides.forEach((slide, index) => {
    if (isHidden(slide)) return;
    inspectSlide(slide.source).headings.forEach((heading, ordinal) => {
      if (previous > 0 && heading.level > previous + 1) {
        // A setext heading cannot be anything but h1 or h2, so it cannot be repaired.
        fixes.push({
          slide: index,
          ordinal,
          from: heading.level,
          to: previous + 1,
          setext: heading.setext,
        });
        previous = heading.setext ? heading.level : previous + 1;
      } else {
        previous = heading.level;
      }
    });
  });
  return fixes;
}

/** Rows closer than this many percent of the canvas height read left to right as one row. */
const ROW_TOLERANCE = 5;

interface Placed {
  block: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ReadingOrderPlan {
  /** Block indexes of the placed blocks in the order they should be read. */
  desired: number[];
  /** Block indexes of the placed blocks as the source orders them. */
  current: number[];
  /** Some placed blocks overlap, so source order is also stacking order and must not change. */
  overlapping: boolean;
}

function planReadingOrder(deck: Deck, slide: Slide): ReadingOrderPlan | null {
  const writingMode =
    slide.config.writingMode ?? deck.frontmatter['writing-mode'];
  if (writingMode && writingMode !== 'horizontal-tb') return null;
  const rtl = (slide.config.dir ?? deck.frontmatter.dir) === 'rtl';

  const placed: Placed[] = [];
  for (const p of inspectSlide(slide.source).positions) {
    if (p.x === undefined || p.y === undefined) continue;
    if (p.w === undefined || p.h === undefined) continue;
    placed.push({
      block: Number(p.anchor.slice(1)),
      x: p.x,
      y: p.y,
      w: p.w,
      h: p.h,
    });
  }
  if (placed.length < 2) return null;

  const byTop = [...placed].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: Placed[][] = [];
  for (const item of byTop) {
    const row = rows[rows.length - 1];
    if (row && item.y - row[0]!.y <= ROW_TOLERANCE) row.push(item);
    else rows.push([item]);
  }
  const desired = rows.flatMap((row) =>
    row.sort((a, b) => (rtl ? b.x - a.x : a.x - b.x)).map((p) => p.block),
  );
  const current = placed.map((p) => p.block).sort((a, b) => a - b);

  const overlapping = placed.some((a, i) =>
    placed
      .slice(i + 1)
      .some(
        (b) =>
          a.x < b.x + b.w &&
          b.x < a.x + a.w &&
          a.y < b.y + b.h &&
          b.y < a.y + a.h,
      ),
  );
  return { desired, current, overlapping };
}

/** Every accessibility problem the skill knows how to find, in slide order. Deterministic: no model. */
export function auditDeck(deck: Deck): A11yFinding[] {
  const findings: A11yFinding[] = [];

  deck.slides.forEach((slide, index) => {
    const inspection = inspectSlide(slide.source);

    inspection.images.forEach((image, ordinal) => {
      const problem = altProblem(image);
      if (!problem) return;
      findings.push({
        rule: problem,
        slide: index,
        ordinal,
        message: ALT_MESSAGES[problem],
        fixable: problem !== 'image-alt-redundant',
      });
    });

    if (inspection.headings.length === 0 && !isHidden(slide)) {
      findings.push({
        rule: 'slide-no-heading',
        slide: index,
        message:
          'Slide has no heading, so it has no name in the page outline for screen reader navigation.',
        fixable: false,
      });
    }

    const order = planReadingOrder(deck, slide);
    if (order && order.desired.some((b, i) => b !== order.current[i])) {
      findings.push({
        rule: 'reading-order',
        slide: index,
        message: order.overlapping
          ? 'Positioned blocks are not in visual reading order, but they overlap, so reordering would change which is on top.'
          : 'Positioned blocks are not in visual reading order (top to bottom, then along the row), which is the order a screen reader follows.',
        fixable: !order.overlapping,
      });
    }
  });

  for (const fix of planHeadingFixes(deck)) {
    findings.push({
      rule: 'heading-order',
      slide: fix.slide,
      ordinal: fix.ordinal,
      message: `Heading level jumps to h${fix.from}; the previous heading allows at most h${fix.to}.`,
      fixable: !fix.setext,
    });
  }

  return findings.sort((a, b) => a.slide - b.slide);
}

// -- Edits -------------------------------------------------------------------

/** Replace the label of the image's `![label](...)` in its paragraph. `null` if it cannot be located. */
function setImageAlt(
  source: string,
  image: SlideImage,
  alt: string,
): string | null {
  const lines = source.split('\n');
  const text = lines.slice(image.startLine, image.endLine).join('\n');

  let start = -1;
  for (let n = 0; n <= image.index; n++) {
    start = text.indexOf('![', start + 1);
    if (start === -1) return null;
  }
  let depth = 1;
  let i = start + 2;
  for (; i < text.length && depth > 0; i++) {
    const ch = text[i];
    if (ch === '\\') i++;
    else if (ch === '[') depth++;
    else if (ch === ']') depth--;
  }
  if (depth !== 0) return null;

  const edited = `${text.slice(0, start + 2)}${alt}${text.slice(i - 1)}`;
  lines.splice(
    image.startLine,
    image.endLine - image.startLine,
    ...edited.split('\n'),
  );
  return lines.join('\n');
}

function setHeadingLevel(
  source: string,
  line: number,
  level: number,
): string | null {
  const lines = source.split('\n');
  const text = lines[line];
  if (text === undefined) return null;
  const next = text.replace(
    /^(\s{0,3})#{1,6}(?=\s|$)/,
    `$1${'#'.repeat(level)}`,
  );
  if (next === text) return null;
  lines[line] = next;
  return lines.join('\n');
}

/**
 * Reorder the placed blocks into `plan.desired`, leaving every other block
 * where it is. `null` if the result does not have the same blocks it started
 * with, so a move that went wrong is never written.
 */
function applyReadingOrder(
  source: string,
  plan: ReadingOrderPlan,
): string | null {
  const count = blockAnchors(source).length;
  const target = Array.from({ length: count }, (_, i) => i);
  plan.current.forEach((slot, k) => {
    target[slot] = plan.desired[k]!;
  });

  let out = source;
  const order = Array.from({ length: count }, (_, i) => i);
  for (let to = 0; to < count; to++) {
    if (order[to] === target[to]) continue;
    const from = order.indexOf(target[to]!);
    out = moveBlock(out, blockAnchors(out), from, to);
    order.splice(to, 0, ...order.splice(from, 1));
  }
  return blockAnchors(out).length === count ? out : null;
}

// -- The model part ----------------------------------------------------------

const ALT_SYSTEM =
  'You write alt text for images in presentation slides. Reply with the alt text only: one sentence of at most 125 characters that says what the image shows and why it is on the slide. Do not start with "Image of" or "Picture of". If the image is purely decorative and carries no information, reply with exactly DECORATIVE.';

const MAX_ALT = 250;

type AltReply = { alt: string } | 'decorative' | null;

/** Turn a model reply into alt text that is safe inside `![...]`, or say why not. */
function readAltReply(reply: string): AltReply {
  const line = reply.trim().split(/\r?\n/)[0] ?? '';
  const unquote = (s: string) => s.replace(/^["'“”‘’]+|["'“”‘’]+$/g, '');
  const text = unquote(unquote(line).replace(/^alt(\s+text)?\s*:\s*/i, ''))
    .replace(/[[\]\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (/^decorative\.?$/i.test(text)) return 'decorative';
  if (text === '' || text.length > MAX_ALT) return null;
  return { alt: text };
}

async function requestAlt(
  ctx: SkillContext,
  slide: Slide,
  image: SlideImage,
): Promise<AltReply> {
  const headings = inspectSlide(slide.source).headings;
  const reply = await ctx.model!.complete({
    system: ALT_SYSTEM,
    prompt: [
      `Slide heading: ${headings[0]?.text || '(none)'}`,
      `Slide text:\n${slide.source.trim().slice(0, 600)}`,
      `Image file: ${image.src}`,
      `Current alt text: ${image.alt.trim() || '(empty)'}`,
    ].join('\n\n'),
    attachments: [{ kind: 'image', src: image.src }],
    signal: ctx.signal,
  });
  return readAltReply(reply);
}

// -- The skill ---------------------------------------------------------------

export type A11yFix = 'alt' | 'heading-order' | 'reading-order';

export interface A11yRepairInput {
  /** Which repairs to make. Default: all of them. */
  fix?: A11yFix[];
  /** Limit to these 0-based slides. Default: every slide. */
  slides?: number[];
}

export interface A11yRepairOutput {
  /** Everything the audit found in the scope. */
  findings: A11yFinding[];
  fixed: A11yFinding[];
  /** The model judged the image decorative, so its empty alt text was left as it is. */
  decorative: A11yFinding[];
  /** Found but not repaired, with why. */
  unresolved: { finding: A11yFinding; reason: string }[];
}

const FIX_OF_RULE: Partial<Record<A11yRule, A11yFix>> = {
  'image-alt': 'alt',
  'image-alt-filename': 'alt',
  'heading-order': 'heading-order',
  'reading-order': 'reading-order',
};

export const a11yRepair: Skill<A11yRepairInput, A11yRepairOutput> = {
  name: 'a11y-repair',
  description:
    'Find and repair accessibility problems in a deck: missing or filename-like image alt text (written by the model), heading levels that skip, and a source order that differs from the visual order of positioned blocks.',
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      fix: {
        type: 'array',
        uniqueItems: true,
        items: { enum: ['alt', 'heading-order', 'reading-order'] },
      },
      slides: { type: 'array', items: { type: 'integer', minimum: 0 } },
    },
  },

  async run(deck, input, ctx) {
    const wanted = new Set<A11yFix>(
      input.fix ?? ['alt', 'heading-order', 'reading-order'],
    );
    const scope = input.slides ? new Set(input.slides) : null;
    const inScope = (slide: number) => !scope || scope.has(slide);

    const findings = auditDeck(deck).filter((f) => inScope(f.slide));
    const fixed: A11yFinding[] = [];
    const decorative: A11yFinding[] = [];
    const unresolved = new Map<A11yFinding, string>();

    const find = (rule: A11yRule[], slide: number, ordinal?: number) =>
      findings.find(
        (f) =>
          rule.includes(f.rule) &&
          f.slide === slide &&
          (ordinal === undefined || f.ordinal === ordinal),
      );

    const sources = deck.slides.map((s) => s.source);

    // Heading levels: in-place edits to one line, so no line numbers move.
    if (wanted.has('heading-order')) {
      for (const fix of planHeadingFixes(deck)) {
        const finding = find(['heading-order'], fix.slide, fix.ordinal);
        if (!finding || !finding.fixable) continue;
        const heading = inspectSlide(sources[fix.slide]!).headings[fix.ordinal];
        const next =
          heading &&
          setHeadingLevel(sources[fix.slide]!, heading.startLine, fix.to);
        if (next) {
          sources[fix.slide] = next;
          fixed.push(finding);
        } else {
          unresolved.set(finding, 'The heading line could not be rewritten.');
        }
      }
    }

    // Alt text: replaces one label in place, verified by re-reading the slide.
    if (wanted.has('alt')) {
      for (const finding of findings) {
        if (FIX_OF_RULE[finding.rule] !== 'alt' || !finding.fixable) continue;
        const slide = deck.slides[finding.slide]!;
        const images = inspectSlide(sources[finding.slide]!).images;
        const image = images[finding.ordinal!];
        if (!image) continue;

        if (!ctx.model) {
          unresolved.set(
            finding,
            'No model was provided to write the alt text.',
          );
          continue;
        }
        let reply: AltReply;
        try {
          reply = await requestAlt(
            ctx,
            { ...slide, source: sources[finding.slide]! },
            image,
          );
        } catch (e) {
          unresolved.set(
            finding,
            `The model request failed: ${(e as Error).message}`,
          );
          continue;
        }
        if (reply === 'decorative') {
          decorative.push(finding);
          continue;
        }
        if (!reply) {
          unresolved.set(
            finding,
            'The model reply was empty or too long to use as alt text.',
          );
          continue;
        }

        const edited = setImageAlt(sources[finding.slide]!, image, reply.alt);
        const after = edited ? inspectSlide(edited).images : [];
        const intact =
          after.length === images.length &&
          after.every((a, i) =>
            i === finding.ordinal
              ? a.alt.trim() !== ''
              : a.alt === images[i]!.alt,
          );
        if (edited && intact) {
          sources[finding.slide] = edited;
          fixed.push(finding);
        } else {
          unresolved.set(
            finding,
            'The image could not be located in the source to edit it.',
          );
        }
      }
    }

    // Reading order: moves blocks, so it goes last, when line numbers may change.
    if (wanted.has('reading-order')) {
      for (const finding of findings.filter(
        (f) => f.rule === 'reading-order',
      )) {
        if (!finding.fixable) continue;
        const slide = {
          ...deck.slides[finding.slide]!,
          source: sources[finding.slide]!,
        };
        const plan = planReadingOrder(deck, slide);
        if (!plan || plan.overlapping) continue;
        const next = applyReadingOrder(slide.source, plan);
        if (next) {
          sources[finding.slide] = next;
          fixed.push(finding);
        } else {
          unresolved.set(
            finding,
            'Reordering the blocks did not keep every block intact.',
          );
        }
      }
    }

    for (const finding of findings) {
      if (fixed.includes(finding) || decorative.includes(finding)) continue;
      if (unresolved.has(finding)) continue;
      const fix = FIX_OF_RULE[finding.rule];
      unresolved.set(
        finding,
        !finding.fixable
          ? 'Needs a person: there is no automatic repair for this.'
          : fix && !wanted.has(fix)
            ? 'Not selected in `fix`.'
            : 'Not repaired.',
      );
    }

    const slides = deck.slides.map((slide, i) =>
      sources[i] === slide.source
        ? slide
        : { ...slide, source: sources[i]!, blocks: blockAnchors(sources[i]!) },
    );

    return {
      deck: { ...deck, slides },
      output: {
        findings,
        fixed,
        decorative,
        unresolved: [...unresolved].map(([finding, reason]) => ({
          finding,
          reason,
        })),
      },
    };
  },
};
