/**
 * Search behind the go-to-slide palette (issue #155). Pure functions over each
 * slide's Markdown `source`: a slide's title is its first heading (or, failing
 * that, its first line of text), its body is every visible line, and a query is
 * either a slide number or whitespace-separated terms that must all appear
 * (case-insensitively) in the title or the body.
 */

export interface SearchableSlide {
  source: string;
}

export interface SlideHit {
  /** Deck slide index (0-based). */
  index: number;
  title: string;
  /** The body line that matched, when the title alone did not; empty otherwise. */
  snippet: string;
}

/** A heading, quote or list marker at the start of a line. */
const LINE_MARKER = /^\s*(?:#{1,6}\s+|(?:>\s*)+|[-*+]\s+|\d+[.)]\s+)/;
const FENCE_LINE = /^\s*(?::{3,}|`{3,}|~{3,})/;
const ATTR_BLOCK = /\s*\{[^{}]*\}/g;
const HEADING = /^\s{0,3}#{1,6}\s+/;
const COMMENT_LINE = /^\s*<!--/;

/** A line as visible text: markers, attribute blocks and link syntax removed. */
function plain(line: string): string {
  return line
    .replace(LINE_MARKER, '')
    .replace(ATTR_BLOCK, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]/g, '$1')
    .replace(/[*_`~]/g, '')
    .trim();
}

/** The visible text lines of a slide, in order, with fences and blanks dropped. */
export function slideLines(source: string): string[] {
  const lines: string[] = [];
  for (const raw of source.split('\n')) {
    if (FENCE_LINE.test(raw) || COMMENT_LINE.test(raw)) continue;
    const text = plain(raw);
    if (text !== '') lines.push(text);
  }
  return lines;
}

/** The slide's first heading, else its first line of text, else `Untitled`. */
export function slideTitle(source: string): string {
  const heading = source
    .split('\n')
    .find((line) => HEADING.test(line) && plain(line) !== '');
  if (heading) return plain(heading);
  return slideLines(source)[0] ?? 'Untitled';
}

export function queryTerms(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

/**
 * The slides matching `query`, best first. An empty query lists every slide in
 * order. A purely numeric query matches slide numbers by prefix (`1` finds 1,
 * 10, 11), exact number first, and falls through to text for slides whose
 * content contains the digits. Otherwise every term must occur in the title or
 * body; title matches rank above body-only matches, and ties keep deck order.
 */
export function searchSlides(
  slides: readonly SearchableSlide[],
  query: string,
): SlideHit[] {
  const terms = queryTerms(query);
  const ranked: { hit: SlideHit; score: number }[] = [];
  slides.forEach((slide, index) => {
    const title = slideTitle(slide.source);
    if (terms.length === 0) {
      ranked.push({ hit: { index, title, snippet: '' }, score: 0 });
      return;
    }
    const number = String(index + 1);
    const numeric = terms.length === 1 && /^\d+$/.test(terms[0]!);
    if (numeric && number === terms[0]) {
      ranked.push({ hit: { index, title, snippet: '' }, score: 4 });
      return;
    }
    if (numeric && number.startsWith(terms[0]!)) {
      ranked.push({ hit: { index, title, snippet: '' }, score: 3 });
      return;
    }
    const lowerTitle = title.toLowerCase();
    const inTitle = terms.every((t) => lowerTitle.includes(t));
    if (inTitle) {
      ranked.push({ hit: { index, title, snippet: '' }, score: 2 });
      return;
    }
    const lines = slideLines(slide.source);
    const haystack = `${lowerTitle}\n${lines.join('\n').toLowerCase()}`;
    if (!terms.every((t) => haystack.includes(t))) return;
    const line = lines.find((l) => {
      const lower = l.toLowerCase();
      return terms.some((t) => lower.includes(t));
    });
    ranked.push({ hit: { index, title, snippet: line ?? '' }, score: 1 });
  });
  return ranked
    .sort((a, b) => b.score - a.score || a.hit.index - b.hit.index)
    .map((r) => r.hit);
}

/** `text` split into `[text, isMatch]` parts around every occurrence of a term, for highlighting. */
export function highlightParts(
  text: string,
  terms: readonly string[],
): [string, boolean][] {
  if (terms.length === 0) return [[text, false]];
  const lower = text.toLowerCase();
  const marked = new Array<boolean>(text.length).fill(false);
  for (const term of terms) {
    for (
      let at = lower.indexOf(term);
      at >= 0;
      at = lower.indexOf(term, at + 1)
    ) {
      marked.fill(true, at, at + term.length);
    }
  }
  const parts: [string, boolean][] = [];
  let from = 0;
  for (let i = 1; i <= text.length; i++) {
    if (i === text.length || marked[i] !== marked[from]) {
      parts.push([text.slice(from, i), marked[from]!]);
      from = i;
    }
  }
  return parts.length ? parts : [[text, false]];
}

/** A long snippet trimmed to a window around its first matching term. */
export function trimSnippet(
  text: string,
  terms: readonly string[],
  max = 60,
): string {
  if (text.length <= max) return text;
  const lower = text.toLowerCase();
  const at = Math.min(
    ...terms.map((t) => lower.indexOf(t)).filter((n) => n >= 0),
    text.length,
  );
  const start = Math.max(0, at - 15);
  const end = Math.min(text.length, start + max);
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
}
