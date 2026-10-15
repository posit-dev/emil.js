/**
 * The localization skill (the wedge, DESIGN 1). A translated deck must be the
 * same deck: the same slides, blocks, vocabulary and links, in another
 * language. So the model never sees or returns a document. It is handed the
 * runs of prose (a heading, a paragraph, a table cell) with everything that is
 * not prose protected behind markers, and each reply is checked against the
 * text it replaces before being spliced back into the exact source lines it
 * came from. A slide whose rendered structure changes anyway is put back
 * untouched and reported.
 *
 * Right-to-left targets get `dir: rtl` on the deck (and a deck that was
 * right-to-left is returned to left-to-right for a left-to-right target).
 */
import { inspectSlide, renderMarkdown } from '@emiljs/core';
import type { Deck, DocumentConfig, SlideText } from '@emiljs/core';
import { requireModel } from '../skill.js';
import type { ModelClient, Skill, SkillContext } from '../skill.js';
import {
  hasProse,
  isLineSafe,
  isRtl,
  protect,
  restore,
} from './translate-text.js';
import type { Protected } from './translate-text.js';

export interface TranslateInput {
  /** BCP-47 tag of the target language, e.g. `de`, `pt-BR`, `ar`. */
  to: string;
  /** The deck's current language, as a hint to the model. Default: the deck's `lang`. */
  from?: string;
  /** Terms to translate a fixed way (or, mapped to themselves, to leave alone). */
  glossary?: Record<string, string>;
}

export interface TranslateUnresolved {
  /** 0-based slide index, or `null` for the document's own text (title, footer). */
  slide: number | null;
  /** The text that was left as it was, shortened. */
  text: string;
  reason: string;
}

export interface TranslateOutput {
  to: string;
  /** How many runs of text were translated. */
  translated: number;
  /** Text left in the source language, with why. */
  unresolved: TranslateUnresolved[];
  /** Whether the deck was set to right-to-left. */
  rtl: boolean;
}

const SYSTEM = [
  'You translate the text of presentation slides.',
  'The user message is JSON with the target language, an optional source language and glossary, and "strings", an array of strings to translate.',
  'Reply with a JSON array of the translations only: the same length and order as "strings", no commentary, no code fence.',
  'Each string is a run of Markdown. Keep its Markdown exactly: emphasis marks (* _ ~~), sub and superscript marks (~ ^), table pipes, and every line break (a string with 2 lines is translated into 2 lines).',
  'Markers like ⟦1⟧ stand for code, math, links or attributes. Keep every marker, exactly once, unchanged. You may move a marker to where it belongs in the translated sentence.',
  'Translate naturally for a spoken presentation. Keep product names, code identifiers and proper nouns. Use the glossary where it applies.',
].join('\n');

const MAX_ATTEMPTS = 2;

function parseReply(reply: string, length: number): string[] | null {
  const text = reply
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) &&
      value.length === length &&
      value.every((v) => typeof v === 'string')
      ? (value as string[])
      : null;
  } catch {
    return null;
  }
}

type Outcome = { ok: true; text: string } | { ok: false; reason: string };

/** Translate protected strings, asking again once for any that come back unusable. */
async function translateStrings(
  model: ModelClient,
  ctx: SkillContext,
  input: TranslateInput,
  from: string | undefined,
  items: Protected[],
): Promise<Outcome[]> {
  const outcomes: Outcome[] = items.map(() => ({
    ok: false,
    reason: 'not translated',
  }));
  let pending = items.map((_, i) => i);

  for (
    let attempt = 0;
    attempt < MAX_ATTEMPTS && pending.length > 0;
    attempt++
  ) {
    const reply = await model.complete({
      system: SYSTEM,
      prompt: JSON.stringify({
        target: input.to,
        ...(from ? { source: from } : {}),
        ...(input.glossary ? { glossary: input.glossary } : {}),
        ...(attempt > 0
          ? {
              note: 'An earlier reply for these strings was rejected. Follow the rules exactly.',
            }
          : {}),
        strings: pending.map((i) => items[i]!.text),
      }),
      schema: {
        type: 'array',
        items: { type: 'string' },
        minItems: pending.length,
        maxItems: pending.length,
      },
      signal: ctx.signal,
    });

    const strings = parseReply(reply, pending.length);
    const still: number[] = [];
    pending.forEach((index, j) => {
      if (!strings) {
        outcomes[index] = {
          ok: false,
          reason: `the reply was not a JSON array of ${pending.length} strings`,
        };
        still.push(index);
        return;
      }
      const checked = restore(items[index]!, strings[j]!);
      outcomes[index] = checked;
      if (!checked.ok) still.push(index);
    });
    pending = still;
  }
  return outcomes;
}

// -- Finding the text in the source ------------------------------------------

interface Segment {
  line: number;
  col: number;
  length: number;
}

/**
 * Where a run of text sits in the source: one segment per line of the run,
 * searched for from the end of the previous run so repeated words land on the
 * right occurrence. `null` if the text is not where the parser said it was.
 */
function locate(
  lines: string[],
  text: SlideText,
  from: { line: number; col: number },
): Segment[] | null {
  const parts = text.content.split('\n');
  for (
    let line = Math.max(text.startLine, from.line);
    line < text.endLine;
    line++
  ) {
    const col =
      lines[line]?.indexOf(parts[0]!, line === from.line ? from.col : 0) ?? -1;
    if (col === -1) continue;

    const segments: Segment[] = [{ line, col, length: parts[0]!.length }];
    for (let k = 1; k < parts.length; k++) {
      const next = lines[line + k];
      const at =
        next === undefined || line + k >= text.endLine
          ? -1
          : next.indexOf(parts[k]!);
      if (at === -1) return null;
      segments.push({ line: line + k, col: at, length: parts[k]!.length });
    }
    return segments;
  }
  return null;
}

/** The rendered shape of a slide with its words taken out: tags and attributes, not text. */
function skeleton(source: string): string {
  return renderMarkdown(source, false, null)
    .replace(/\b(alt|title|data-emiljs-placeholder-text)="[^"]*"/g, '$1=""')
    .replace(/>[^<]*</g, '><');
}

const brief = (text: string) =>
  text.length > 60 ? `${text.slice(0, 57)}...` : text;

interface SlideResult {
  source: string;
  translated: number;
  unresolved: TranslateUnresolved[];
}

async function translateSlide(
  model: ModelClient,
  ctx: SkillContext,
  input: TranslateInput,
  from: string | undefined,
  index: number,
  source: string,
): Promise<SlideResult> {
  const lines = source.split('\n');
  const unresolved: TranslateUnresolved[] = [];

  const runs: { raw: string; prot: Protected; at: Segment[] }[] = [];
  let cursor = { line: 0, col: 0 };
  for (const text of inspectSlide(source).texts) {
    const at = locate(lines, text, cursor);
    const prot = protect(text.content);
    if (at) {
      const last = at[at.length - 1]!;
      cursor = { line: last.line, col: last.col + last.length };
    }
    if (!hasProse(prot.text)) continue;
    if (!at) {
      unresolved.push({
        slide: index,
        text: brief(text.content),
        reason: 'The text could not be found in the source to replace it.',
      });
    } else if (!isLineSafe(text.content, prot)) {
      unresolved.push({
        slide: index,
        text: brief(text.content),
        reason:
          'A protected span (math, code) runs across lines, so this text is left as it is.',
      });
    } else {
      runs.push({ raw: text.content, prot, at });
    }
  }
  if (runs.length === 0) return { source, translated: 0, unresolved };

  const outcomes = await translateStrings(
    model,
    ctx,
    input,
    from,
    runs.map((r) => r.prot),
  );

  const edits: (Segment & { text: string })[] = [];
  let applied = 0;
  runs.forEach((run, i) => {
    const outcome = outcomes[i]!;
    if (!outcome.ok) {
      unresolved.push({
        slide: index,
        text: brief(run.raw),
        reason: `The model's translation was rejected: ${outcome.reason}.`,
      });
      return;
    }
    const translated = outcome.text.split('\n');
    run.at.forEach((segment, k) =>
      edits.push({ ...segment, text: translated[k]! }),
    );
    applied++;
  });

  // Later in the source first, so earlier columns and lines stay where they were.
  edits.sort((a, b) => b.line - a.line || b.col - a.col);
  for (const e of edits) {
    const line = lines[e.line]!;
    lines[e.line] =
      line.slice(0, e.col) + e.text + line.slice(e.col + e.length);
  }
  const next = lines.join('\n');

  if (applied > 0 && skeleton(next) !== skeleton(source)) {
    return {
      source,
      translated: 0,
      unresolved: [
        ...unresolved,
        {
          slide: index,
          text: '(the whole slide)',
          reason:
            "The translation changed the slide's structure (markup, links or blocks), so the slide was left in the source language.",
        },
      ],
    };
  }
  return { source: next, translated: applied, unresolved };
}

// -- The deck's own text -----------------------------------------------------

interface MetaField {
  slide: number | null;
  value: string;
  set(value: string): void;
}

function metaFields(
  deck: Deck,
  doc: DocumentConfig,
  slides: (Record<string, unknown> | null)[],
): MetaField[] {
  const fields: MetaField[] = [];
  const add = (
    owner: Record<string, unknown> | null | undefined,
    key: string,
    slide: number | null,
  ) => {
    const value = owner?.[key];
    if (typeof value === 'string' && value.trim() !== '') {
      fields.push({ slide, value, set: (v) => void (owner![key] = v) });
    }
  };
  add(doc as Record<string, unknown>, 'title', null);
  const defaults = doc.defaults as Record<string, unknown> | undefined;
  add(defaults, 'footer', null);
  add(defaults, 'logo-alt', null);
  deck.slides.forEach((_, i) => {
    add(slides[i], 'footer', i);
    add(slides[i], 'logo-alt', i);
  });
  return fields;
}

// -- The skill ---------------------------------------------------------------

export const translate: Skill<TranslateInput, TranslateOutput> = {
  name: 'translate',
  description:
    'Translate a deck into another language, keeping its slides, blocks, links, code, math and styling vocabulary exactly as they are, and set the deck language (and right-to-left direction where the language needs it).',
  inputSchema: {
    type: 'object',
    required: ['to'],
    additionalProperties: false,
    properties: {
      to: { type: 'string', pattern: '^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$' },
      from: { type: 'string', pattern: '^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$' },
      glossary: { type: 'object', additionalProperties: { type: 'string' } },
    },
  },

  async run(deck, input, ctx) {
    const model = requireModel(ctx);
    const from = input.from ?? deck.frontmatter.lang;
    const unresolved: TranslateUnresolved[] = [];
    let translated = 0;

    // Frontmatter is cloned before it is edited: the input deck is never mutated.
    const doc: DocumentConfig = structuredClone(deck.frontmatter);
    const slideFm = deck.slides.map((s) =>
      s.frontmatter ? structuredClone(s.frontmatter) : null,
    );

    const fields = metaFields(deck, doc, slideFm);
    if (fields.length > 0) {
      const items = fields.map((f) => protect(f.value));
      const outcomes = await translateStrings(model, ctx, input, from, items);
      outcomes.forEach((outcome, i) => {
        const field = fields[i]!;
        if (outcome.ok) {
          field.set(outcome.text);
          translated++;
        } else {
          unresolved.push({
            slide: field.slide,
            text: brief(field.value),
            reason: `The model's translation was rejected: ${outcome.reason}.`,
          });
        }
      });
    }

    const sources: string[] = [];
    for (const [i, slide] of deck.slides.entries()) {
      const result = await translateSlide(
        model,
        ctx,
        input,
        from,
        i,
        slide.source,
      );
      sources.push(result.source);
      translated += result.translated;
      unresolved.push(...result.unresolved);
    }

    const rtl = isRtl(input.to);
    doc.lang = input.to;
    if (rtl) doc.dir = 'rtl';
    else if (doc.dir === 'rtl') delete doc.dir;

    const slides = deck.slides.map((slide, i) => ({
      ...slide,
      source: sources[i]!,
      frontmatter: slideFm[i] ?? slide.frontmatter,
    }));

    return {
      deck: { ...deck, frontmatter: doc, slides },
      output: { to: input.to, translated, unresolved, rtl },
    };
  },
};
