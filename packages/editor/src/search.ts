/**
 * Deck-wide find and replace (issue #143). Pure functions over each slide's
 * `source` and its block anchors (SPEC A12), the same units `blockText` and
 * `replaceBlockText` use, so a replacement is a splice of one slide's source
 * that the caller hands to `editSlide`, never a raw string replace over the
 * deck file.
 *
 * Only a block's visible text is searched: fenced-div fence lines (`:::`),
 * code fence lines and every `{...}` attribute block (trailing, or after a
 * bracketed span's `]`) are skipped, so a search for `left` does not hit
 * `{left=10}` and `]{` hits nothing. Code block contents are searched as
 * written, braces included. Matches never span lines or an attribute block.
 */
import type { BlockAnchor } from '@emiljs/core';
import { isBlockLocked } from './blocks.js';

export interface FindOptions {
  caseSensitive: boolean;
  wholeWord: boolean;
  regex: boolean;
}

export const DEFAULT_FIND_OPTIONS: FindOptions = {
  caseSensitive: false,
  wholeWord: false,
  regex: false,
};

/** The slice of a slide the search needs (a `DeckModel` slide satisfies it). */
export interface SearchableSlide {
  source: string;
  blocks: BlockAnchor[];
  /** The slide's own frontmatter, read for `locked: true` (SPEC A32). */
  frontmatter?: Record<string, unknown> | null;
}

export interface FindMatch {
  /** Deck slide index. */
  slide: number;
  /** The containing block's anchor (`b0`, …) within the slide. */
  anchor: string;
  /** 0-based line within the slide's `source`. */
  line: number;
  /** Column range within that line (end exclusive). */
  start: number;
  end: number;
  /** The matched text. */
  text: string;
  /** The whole line, for showing the match in context. */
  lineText: string;
  /** Regex capture groups (`$1`…), for expanding a regex replacement. */
  groups: string[];
  /** The containing block is locked, or its slide is (issue #172): found, but never replaced. */
  locked: boolean;
}

/** A fenced-div fence or a code fence: structure, not visible text. */
const FENCE_LINE = /^\s*(:{3,}|`{3,}|~{3,})/;

/** Build the matcher, or `null` for an empty or (in regex mode) invalid query. */
export function compileQuery(
  query: string,
  options: FindOptions,
): RegExp | null {
  if (query === '') return null;
  let pattern = options.regex
    ? query
    : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (options.wholeWord)
    pattern = `(?<![\\p{L}\\p{N}_])(?:${pattern})(?![\\p{L}\\p{N}_])`;
  try {
    return new RegExp(pattern, options.caseSensitive ? 'gu' : 'giu');
  } catch {
    return null;
  }
}

const CODE_FENCE = /^\s*(`{3,}|~{3,})/;
const ATTR_BLOCK = /\{[^{}]*\}/g;
/** A heading, quote or list marker at the start of a line. */
const LINE_MARKER = /^\s*(?:#{1,6}\s+|(?:>\s*)+|[-*+]\s+|\d+[.)]\s+)/;
/** `[text]` plus whatever makes it a link, image or span: `(url)`, `[ref]` or `{attrs}`. */
const BRACKETED = /(!?)\[([^\]]*)\](\([^)]*\)|\[[^\]]*\]|(?=\{))?/g;

/**
 * The searchable `[start, end)` column ranges of one line: its visible text,
 * without the Markdown syntax around it. Masked out are the leading heading,
 * quote or list marker, every `{...}` attribute block (trailing, or after a
 * bracketed span's `]`), and the brackets and destination of a link, image or
 * span (`[text](url)`, `![alt](url)`, `[text]{...}`; an image's alt text is
 * not visible either). A bare `[1]` is literal text and stays. Code is literal
 * text, so inside a code block the whole line is searchable.
 */
function visibleSegments(line: string, inCode: boolean): [number, number][] {
  if (inCode) return [[0, line.length]];
  const masked = new Array<boolean>(line.length).fill(false);
  const mask = (from: number, to: number): void => {
    masked.fill(true, from, to);
  };
  mask(0, LINE_MARKER.exec(line)?.[0].length ?? 0);
  for (const attrs of line.matchAll(ATTR_BLOCK)) {
    mask(attrs.index, attrs.index + attrs[0].length);
  }
  for (const link of line.matchAll(BRACKETED)) {
    const [whole, bang, inner, dest] = link;
    // A bracket pair with no destination or attributes is plain text.
    if (!dest && !(line[link.index + whole.length] === '{')) continue;
    const textFrom = link.index + bang!.length + 1;
    mask(link.index, textFrom);
    mask(textFrom + inner!.length, link.index + whole.length);
    if (bang) mask(textFrom, textFrom + inner!.length);
  }
  const segments: [number, number][] = [];
  let from = -1;
  for (let i = 0; i <= line.length; i++) {
    if (i < line.length && !masked[i]) {
      if (from < 0) from = i;
    } else if (from >= 0) {
      segments.push([from, i]);
      from = -1;
    }
  }
  return segments;
}

/** Every match in one slide, in source order. */
export function findInSlide(
  slide: SearchableSlide,
  slideIndex: number,
  re: RegExp,
): FindMatch[] {
  const lines = slide.source.split('\n');
  const matches: FindMatch[] = [];
  const frontmatter = slide.frontmatter ?? null;
  for (const block of slide.blocks) {
    const locked = isBlockLocked({ source: slide.source, frontmatter }, block);
    let inCode = false;
    for (let line = block.startLine; line < block.endLine; line++) {
      const lineText = lines[line] ?? '';
      if (CODE_FENCE.test(lineText)) {
        inCode = !inCode;
        continue;
      }
      if (!inCode && FENCE_LINE.test(lineText)) continue;
      for (const [from, to] of visibleSegments(lineText, inCode)) {
        const visible = lineText.slice(from, to);
        re.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = re.exec(visible)) !== null) {
          if (m[0] === '') {
            // A zero-width match (an empty regex alternative) is not a hit.
            re.lastIndex++;
            continue;
          }
          matches.push({
            slide: slideIndex,
            anchor: block.anchor,
            line,
            start: from + m.index,
            end: from + m.index + m[0].length,
            text: m[0],
            lineText,
            groups: m.slice(1).map((g) => g ?? ''),
            locked,
          });
        }
      }
    }
  }
  return matches;
}

/** Every match across the deck, in slide then source order. */
export function findInDeck(
  slides: readonly SearchableSlide[],
  query: string,
  options: FindOptions,
): FindMatch[] {
  const re = compileQuery(query, options);
  if (!re) return [];
  return slides.flatMap((slide, i) => findInSlide(slide, i, re));
}

/** Expand `$1`, `$&` and `$$` in a regex replacement from a match. */
function expand(replacement: string, match: FindMatch): string {
  return replacement.replace(/\$(\$|&|\d{1,2})/g, (whole, token: string) => {
    if (token === '$') return '$';
    if (token === '&') return match.text;
    const group = match.groups[Number(token) - 1];
    return group === undefined ? whole : group;
  });
}

/**
 * Apply `matches` (all from one slide) to its source, skipping the ones in a
 * locked block or slide (issue #172). Splices from the end so
 * earlier column offsets stay valid. A literal (non-regex) replacement is
 * inserted verbatim, so `$` in it means a dollar sign.
 */
export function replaceMatches(
  source: string,
  matches: readonly FindMatch[],
  replacement: string,
  options: FindOptions,
): string {
  const lines = source.split('\n');
  const ordered = matches
    .filter((match) => !match.locked)
    .sort((a, b) => (a.line === b.line ? b.start - a.start : b.line - a.line));
  for (const match of ordered) {
    const line = lines[match.line];
    if (line === undefined) continue;
    const text = options.regex ? expand(replacement, match) : replacement;
    lines[match.line] =
      line.slice(0, match.start) + text + line.slice(match.end);
  }
  return lines.join('\n');
}
