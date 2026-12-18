// Paragraphs, character runs and list levels of a text storage (type 2001).
//
// A storage holds the whole text of a box in field 3, and a set of tables keyed by character index
// (all confirmed against the fixtures):
//   5  paragraph style      { 1[]: { 1: char index, 2?: { 1: style id } } }   a missing ref keeps the previous one
//   6  paragraph data       { 1[]: { 1: char index, 2: list level, 3: ... } }
//   7  list style           same shape as 5, overrides the paragraph style's own list style
//   8  character style      same shape as 5, but a missing ref means "no character style" (a reset)
//   11 link                 same shape as 8; the ref is a hyperlink object (2032) whose field 2 is the URL
// Paragraphs are separated by CR, LF or U+2029. U+2028 and VT are soft line breaks inside one.
// U+FFFC marks an inline object (a slide number, for one) and is dropped.
import { num, ref, str, sub, subs } from './fields.js';
import { parseMessage, type Field, type Message } from './iwa.js';

type Msg = Message | undefined;

export const OBJECT_REPLACEMENT = '\uFFFC';

export interface TableEntry {
  index: number;
  ref: number | undefined;
}

/** One of the storage's attribute tables, sorted by character index. */
export function tableEntries(storage: Msg, field: number): TableEntry[] {
  return subs(sub(storage, field), 1)
    .map((e) => ({ index: num(e, 1), ref: ref(e, 2) || undefined }))
    .sort((a, b) => a.index - b.index);
}

/**
 * The object an attribute table assigns to character `i`: the last entry at or before it. With
 * `inherit`, an entry with no ref is skipped (the previous style carries on); without it, such an
 * entry clears the style.
 */
export function entryAt(
  entries: TableEntry[],
  i: number,
  inherit: boolean,
): number | undefined {
  let found: number | undefined;
  for (const e of entries) {
    if (e.index > i) break;
    if (inherit && e.ref === undefined) continue;
    found = e.ref;
  }
  return found;
}

/** The list level of the paragraph starting at `i` (storage field 6, second field of the last entry before it). */
function levelAt(storage: Msg, i: number): number {
  let level = 0;
  for (const e of subs(sub(storage, 6), 1)) {
    if (num(e, 1) > i) break;
    level = num(e, 2);
  }
  return level;
}

export interface TextRun {
  /** The run's text; soft line breaks are `\n`. Never empty. */
  text: string;
  /** Character style id, or undefined for the paragraph's own look. */
  charStyle: number | undefined;
  /** The URL the run links to. */
  link?: string | undefined;
}

export interface TextParagraph {
  runs: TextRun[];
  paraStyle: number | undefined;
  /** The storage's own list style for this paragraph; undefined falls back to the paragraph style's. */
  listStyle: number | undefined;
  level: number;
}

const SEPARATOR = /\r\n|[\r\n\u2029]/g;

/**
 * The paragraphs of a storage, each split into runs at every character-style change. Paragraphs
 * with no text are dropped (a blank line is spacing, which the paragraph styles carry).
 */
export function readParagraphs(
  storage: Msg,
  /** The URL of a hyperlink object, by id. Without it links are dropped. */
  urlOf: (id: number) => string | undefined = () => undefined,
): TextParagraph[] {
  const text = str(storage, 3) ?? '';
  const paraStyles = tableEntries(storage, 5);
  const listStyles = tableEntries(storage, 7);
  const charStyles = tableEntries(storage, 8);
  const links = tableEntries(storage, 11);
  const breaks = [...new Set([...charStyles, ...links].map((e) => e.index))];
  const out: TextParagraph[] = [];
  let start = 0;
  const push = (end: number): void => {
    const cuts = [
      start,
      ...breaks.filter((i) => i > start && i < end).sort((a, b) => a - b),
      end,
    ];
    const runs: TextRun[] = [];
    for (let k = 0; k + 1 < cuts.length; k++) {
      const piece = text
        .slice(cuts[k], cuts[k + 1])
        .replaceAll(OBJECT_REPLACEMENT, '')
        .replace(/[\u2028\v]/g, '\n');
      if (!piece) continue;
      const link = entryAt(links, cuts[k]!, false);
      runs.push({
        text: piece,
        charStyle: entryAt(charStyles, cuts[k]!, false),
        ...(link ? { link: urlOf(link) } : {}),
      });
    }
    if (runs.some((r) => r.text.trim())) {
      out.push({
        runs,
        paraStyle: entryAt(paraStyles, start, true),
        listStyle: entryAt(listStyles, start, true),
        level: levelAt(storage, start),
      });
    }
  };
  for (const m of text.matchAll(SEPARATOR)) {
    push(m.index);
    start = m.index + m[0].length;
  }
  push(text.length);
  return out;
}

/** The plain text of paragraphs, one per line. */
export const plainText = (paragraphs: TextParagraph[]): string =>
  paragraphs
    .map((p) =>
      p.runs
        .map((r) => r.text)
        .join('')
        .trim(),
    )
    .join('\n');

/** Where to look objects up by id (a `KeyPackage` is one). */
export interface Lookup {
  message(id: number): Message | undefined;
}

/**
 * One per-level value of a list style (2023), read at `level` (clamped to the last level the style
 * lists). A style made by overriding another holds only what changed and names its parent at 1.3.1,
 * so an absent or empty value is looked up in the parent, up the chain.
 */
export function listValue(
  src: Lookup,
  styleId: number | undefined,
  field: number,
  level: number,
): Field | undefined {
  let id = styleId;
  for (let depth = 0; id && depth < 8; depth++) {
    const m = src.message(id);
    const list = m?.[field];
    const x = list?.[Math.min(level, (list?.length ?? 1) - 1)];
    if (x && !(x.t === 2 && x.v.length === 0)) return x;
    id = ref(sub(m, 1), 3);
  }
  return undefined;
}

/**
 * A property message (field 11 character properties, field 12 paragraph properties) of a style,
 * with what it does not set filled in from its parent styles (1.3.1, up the chain). A style made
 * by overriding another holds only the properties that changed.
 */
export function inheritedProps(
  src: Lookup,
  styleId: number | undefined,
  field: number,
): Message | undefined {
  const chain: Message[] = [];
  let id = styleId;
  for (let depth = 0; id && depth < 8; depth++) {
    const m = src.message(id);
    const own = sub(m, field);
    if (own) chain.push(own);
    id = ref(sub(m, 1), 3);
  }
  if (!chain.length) return undefined;
  return Object.assign({}, ...chain.reverse()) as Message;
}

/** The style's own name (1.1), or its nearest named ancestor's, and whether that name is its own. */
export function styleName(
  src: Lookup,
  styleId: number | undefined,
): { name: string; own: boolean } | undefined {
  let id = styleId;
  for (let depth = 0; id && depth < 8; depth++) {
    const m = src.message(id);
    const name = str(sub(m, 1), 1);
    if (name) return { name, own: depth === 0 };
    id = ref(sub(m, 1), 3);
  }
  return undefined;
}

/** A numeric per-level value of a list style (a varint, or a float32 such as an indent in points). */
export function listNumber(
  src: Lookup,
  styleId: number | undefined,
  field: number,
  level: number,
): number | undefined {
  const x = listValue(src, styleId, field, level);
  if (x?.t === 0) return Number(x.v);
  if (x?.t === 5) return x.v.readFloatLE(0);
  return undefined;
}

/** What a list style puts before each paragraph at a level (field 11). */
export const LABEL = { none: 0, image: 1, bullet: 2, number: 3 } as const;

/** The bullet character at a level (field 16). */
export function bulletChar(
  src: Lookup,
  styleId: number | undefined,
  level: number,
): string | undefined {
  const x = listValue(src, styleId, 16, level);
  return x?.t === 2 ? x.v.toString() : undefined;
}

/** The bullet colour message (field 21), if the style or a parent sets one. */
export function bulletColor(
  src: Lookup,
  styleId: number | undefined,
): Message | undefined {
  const x = listValue(src, styleId, 21, 0);
  return x?.t === 2 ? parseMessage(x.v) : undefined;
}

/**
 * How a numbered list counts (field 15). The values come in groups of three, one group per kind
 * of number, and the position in the group is the punctuation. Confirmed: 0 `1.`, 1 `(1)`,
 * 2 `1)`, 3 `I.`, 6 `i.`, 9 `A.`, 12 `a.`. The rest of each group (4, 5, 7, 8, ...) follows the
 * pattern and has not been seen.
 */
export interface NumberFormat {
  type:
    'decimal' | 'upper-roman' | 'lower-roman' | 'upper-alpha' | 'lower-alpha';
  punctuation: 'dot' | 'both' | 'right';
}

export function numberFormat(code: number): NumberFormat | undefined {
  const type = (
    [
      'decimal',
      'upper-roman',
      'lower-roman',
      'upper-alpha',
      'lower-alpha',
    ] as const
  )[Math.floor(code / 3)];
  const punctuation = (['dot', 'both', 'right'] as const)[code % 3];
  return type && punctuation ? { type, punctuation } : undefined;
}

/** Backslash-escape what Markdown (and emil.js's math, sub and superscript) would read as syntax. */
export const escapeInline = (s: string): string =>
  s.replace(/[\\`*_{}[\]<>|$~^]/g, '\\$&');

/** Escape what would turn a paragraph's first characters into a heading, a list or a quote. */
export const escapeStart = (s: string): string =>
  s.replace(/^([#>+-])/, '\\$1').replace(/^(\d+)([.)])/, '$1\\$2');
