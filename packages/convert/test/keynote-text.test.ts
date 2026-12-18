import { describe, expect, it } from 'vitest';
import { charProps } from '../src/keynote/schema.js';
import {
  bulletChar,
  entryAt,
  escapeInline,
  escapeStart,
  listNumber,
  numberFormat,
  plainText,
  readParagraphs,
  tableEntries,
} from '../src/keynote/text.js';
import { f32, msg, parsed, text, varint } from './encode.js';

/** A storage attribute table: [char index, object id?] per entry. */
const table = (rows: [number, number?][]) =>
  msg({
    1: rows.map(([i, id]) =>
      msg({ 1: varint(i), ...(id ? { 2: msg({ 1: varint(id) }) } : {}) }),
    ),
  });

describe('text storage tables', () => {
  const storage = parsed({
    5: table([[0, 10], [6], [13]]),
  });

  it('reads entries sorted by character index, with a missing ref as undefined', () => {
    expect(tableEntries(storage, 5)).toEqual([
      { index: 0, ref: 10 },
      { index: 6, ref: undefined },
      { index: 13, ref: undefined },
    ]);
  });

  it('entryAt inherits the previous ref, or resets on an entry without one', () => {
    const entries = tableEntries(storage, 5);
    expect(entryAt(entries, 8, true)).toBe(10);
    expect(entryAt(entries, 8, false)).toBeUndefined();
    expect(entryAt(entries, 0, false)).toBe(10);
    expect(entryAt([], 3, true)).toBeUndefined();
  });
});

describe('readParagraphs', () => {
  it('splits paragraphs on CR, LF and U+2029 and drops empty ones', () => {
    const p = readParagraphs(parsed({ 3: text('First\rSecond\n\nThird ') }));
    expect(plainText(p)).toBe('First\nSecond\nThird');
  });

  it('splits runs where the character style changes and resets on an entry without a ref', () => {
    const p = readParagraphs(
      parsed({
        3: text('plain bold plain'),
        8: table([[0], [6, 77], [10]]),
      }),
    );
    expect(p).toHaveLength(1);
    expect(p[0]!.runs).toEqual([
      { text: 'plain ', charStyle: undefined },
      { text: 'bold', charStyle: 77 },
      { text: ' plain', charStyle: undefined },
    ]);
  });

  it('gives each paragraph its own runs, paragraph style, list style and level', () => {
    const p = readParagraphs(
      parsed({
        3: text('one\rtwo'),
        5: table([[0, 5], [4]]),
        6: msg({
          1: [
            msg({ 1: varint(0), 2: varint(0), 3: varint(0) }),
            msg({ 1: varint(4), 2: varint(2), 3: varint(0) }),
          ],
        }),
        7: table([[0, 9]]),
      }),
    );
    expect(p.map((x) => [x.paraStyle, x.listStyle, x.level])).toEqual([
      [5, 9, 0],
      [5, 9, 2],
    ]);
  });

  it('turns a soft line break into a newline and drops the inline-object marker', () => {
    const p = readParagraphs(parsed({ 3: text('a b￼') }));
    expect(p[0]!.runs).toEqual([{ text: 'a\nb', charStyle: undefined }]);
    expect(readParagraphs(parsed({ 3: text('￼') }))).toEqual([]);
  });

  it('is empty for a storage with no text', () => {
    expect(readParagraphs(undefined)).toEqual([]);
    expect(readParagraphs(parsed({}))).toEqual([]);
  });
});

describe('list styles', () => {
  // Style 1 is a full style; style 2 overrides it and only changes the bullet at level 0.
  const styles: Record<number, ReturnType<typeof parsed>> = {
    1: parsed({
      11: [varint(2), varint(3)],
      13: [f32(0), f32(30)],
      16: [text('•'), text('–')],
    }),
    2: parsed({
      1: msg({ 3: msg({ 1: varint(1) }) }),
      16: [text('★'), msg({})],
    }),
  };
  const src = { message: (id: number) => styles[id] };

  it('reads a per-level value and clamps to the last level', () => {
    expect(listNumber(src, 1, 11, 0)).toBe(2);
    expect(listNumber(src, 1, 11, 1)).toBe(3);
    expect(listNumber(src, 1, 11, 8)).toBe(3);
    expect(listNumber(src, 1, 13, 1)).toBe(30); // a float32 indent
    expect(listNumber(src, 1, 99, 0)).toBeUndefined();
    expect(bulletChar(src, 1, 1)).toBe('–');
    expect(bulletChar(src, undefined, 0)).toBeUndefined();
  });

  it('walks to the parent style for what an override does not set', () => {
    expect(listNumber(src, 2, 11, 0)).toBe(2);
    expect(bulletChar(src, 2, 0)).toBe('★');
    expect(bulletChar(src, 2, 1)).toBe('–'); // an empty entry is inherited
  });

  it('names a number format from its code (confirmed codes and the pattern around them)', () => {
    expect(numberFormat(0)).toEqual({ type: 'decimal', punctuation: 'dot' });
    expect(numberFormat(1)).toEqual({ type: 'decimal', punctuation: 'both' });
    expect(numberFormat(2)).toEqual({ type: 'decimal', punctuation: 'right' });
    expect(numberFormat(3)?.type).toBe('upper-roman');
    expect(numberFormat(6)?.type).toBe('lower-roman');
    expect(numberFormat(9)?.type).toBe('upper-alpha');
    expect(numberFormat(12)).toEqual({
      type: 'lower-alpha',
      punctuation: 'dot',
    });
    expect(numberFormat(99)).toBeUndefined();
  });
});

describe('links', () => {
  it('splits a run at a link and resolves its URL', () => {
    const p = readParagraphs(
      parsed({ 3: text('go to link now'), 11: table([[0], [6, 40], [10]]) }),
      (id) => (id === 40 ? 'https://example.com' : undefined),
    );
    expect(p[0]!.runs.map((r) => [r.text, r.link])).toEqual([
      ['go to ', undefined],
      ['link', 'https://example.com'],
      [' now', undefined],
    ]);
  });
});

describe('character properties', () => {
  it('reads only what the style sets, so a character style stays an override', () => {
    expect(charProps(parsed({ 1: varint(1), 5: text('Helvetica') }))).toEqual({
      weight: 700,
    });
    expect(charProps(parsed({ 2: varint(1) }))).toEqual({ italic: true });
    expect(charProps(parsed({ 3: f32(60) }))).toEqual({ size: 60 });
    expect(charProps(parsed({}))).toEqual({});
    expect(charProps(undefined)).toEqual({});
  });

  it('reads decorations, baseline and capitalisation (fields confirmed against text-decorations.key)', () => {
    expect(charProps(parsed({ 11: varint(1) }))).toEqual({ underline: true });
    expect(charProps(parsed({ 12: varint(1) }))).toEqual({ strike: true });
    expect(charProps(parsed({ 10: varint(1) }))).toEqual({ baseline: 'super' });
    expect(charProps(parsed({ 10: varint(2) }))).toEqual({ baseline: 'sub' });
    expect(charProps(parsed({ 14: f32(5) }))).toEqual({ shift: 5 });
    expect(charProps(parsed({ 13: varint(1) }))).toEqual({ caps: 'upper' });
    expect(charProps(parsed({ 13: varint(2) }))).toEqual({ caps: 'small' });
    expect(charProps(parsed({ 13: varint(3) }))).toEqual({ caps: 'title' });
    expect(charProps(parsed({ 13: varint(9) }))).toEqual({ unknownCaps: 9 });
    expect(charProps(parsed({ 10: varint(0), 11: varint(0) }))).toEqual({});
  });

  it('an explicit zero bold is a normal weight, not "unset"', () => {
    expect(charProps(parsed({ 1: varint(0) }))).toEqual({ weight: 400 });
  });

  it('names the weight from the font when bold is unset', () => {
    expect(charProps(parsed({ 5: text('HelveticaNeue-Medium') }))).toEqual({
      weight: 500,
    });
  });
});

describe('markdown escaping', () => {
  it('escapes inline syntax, including emil.js math, sub and superscript', () => {
    expect(escapeInline('a*b_c [d] {e} $5 ~x~ ^y^ `z` <i> | \\')).toBe(
      'a\\*b\\_c \\[d\\] \\{e\\} \\$5 \\~x\\~ \\^y\\^ \\`z\\` \\<i\\> \\| \\\\',
    );
  });

  it('escapes what would start a heading, a list or a quote', () => {
    expect(escapeStart('# not a heading')).toBe('\\# not a heading');
    expect(escapeStart('- not a bullet')).toBe('\\- not a bullet');
    expect(escapeStart('1. not a list')).toBe('1\\. not a list');
    expect(escapeStart('> quote')).toBe('\\> quote');
    expect(escapeStart('plain - text')).toBe('plain - text');
  });
});
