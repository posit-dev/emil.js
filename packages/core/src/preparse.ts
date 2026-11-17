/**
 * The preparser. Lifts `---`-fenced YAML frontmatter out by position and splits
 * the deck into slides on `***`, before any Markdown parsing runs (DESIGN 5.3).
 *
 * This step exists because stock CommonMark/Pandoc will not read mid-document
 * metadata and would mis-parse a `---` fence as a setext heading. Splitting on
 * `***` (never `---`) and lifting fences here avoids that collision entirely.
 */
import { parse as parseYaml, YAMLParseError } from 'yaml';
import { rememberFrontmatterSource } from './frontmatterSource.js';

/** The frontmatter YAML could not be parsed. `line`/`column` are 1-based positions in the whole deck source. */
export class FrontmatterYamlError extends Error {
  readonly line: number;
  readonly column: number;
  constructor(detail: string, line: number, column: number) {
    super(
      `Invalid frontmatter YAML at line ${line}, column ${column}: ${detail}`,
    );
    this.name = 'FrontmatterYamlError';
    this.line = line;
    this.column = column;
  }
}

export type FrontmatterBlock = Record<string, unknown> | null;

export interface RawSlide {
  /** Per-slide frontmatter (a leading `---` fence in the slide), or null. */
  frontmatter: FrontmatterBlock;
  /** The slide's Markdown body, with any leading frontmatter fence removed. */
  body: string;
  /** 1-based line in the deck source where `body` starts (for diagnostics that point back at the file). */
  line: number;
}

export interface PreparseResult {
  /** Document-wide frontmatter (the first fence at the top of the deck), or null. */
  document: FrontmatterBlock;
  slides: RawSlide[];
}

const FENCE = /^-{3,}\s*$/;
const SLIDE_BREAK = /^\*{3,}\s*$/;
const CODE_FENCE = /^\s*(```|~~~)/;
const CONTAINER_FENCE = /^\s*(:{3,})/;
const BLANK = /^\s*$/;

/**
 * Extract a leading `---`-fenced block from `text`, skipping leading blank
 * lines. Returns the parsed YAML and the remaining text, or `null` frontmatter
 * and the original text when there is no leading fence.
 */
function extractLeadingFrontmatter(
  text: string,
  /** Lines of the deck source that precede `text`, so errors report deck lines. */
  lineOffset: number,
): {
  frontmatter: FrontmatterBlock;
  rest: string;
  /** How many leading lines of `text` the fence consumed (0 without one). */
  consumed: number;
} {
  const lines = text.split('\n');
  let i = 0;
  while (i < lines.length && BLANK.test(lines[i]!)) i++;

  if (i >= lines.length || !FENCE.test(lines[i]!)) {
    return { frontmatter: null, rest: text, consumed: 0 };
  }

  // Find the closing fence.
  let close = -1;
  for (let j = i + 1; j < lines.length; j++) {
    if (FENCE.test(lines[j]!)) {
      close = j;
      break;
    }
  }
  if (close === -1) {
    // Unterminated fence: treat as ordinary content, not frontmatter.
    return { frontmatter: null, rest: text, consumed: 0 };
  }

  const yamlSource = lines.slice(i + 1, close).join('\n');
  let parsed: unknown;
  try {
    parsed = parseYaml(yamlSource);
  } catch (e) {
    if (!(e instanceof YAMLParseError)) throw e;
    // The first YAML line sits right after the opening fence.
    const first = lineOffset + i + 2;
    const pos = e.linePos?.[0];
    throw new FrontmatterYamlError(
      e.message.split('\n')[0]!.replace(/ at line \d+, column \d+:?$/, ''),
      first + (pos ? pos.line - 1 : 0),
      pos?.col ?? 1,
    );
  }
  const frontmatter =
    parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  rememberFrontmatterSource(frontmatter, yamlSource);
  const rest = lines.slice(close + 1).join('\n');
  return { frontmatter, rest, consumed: close + 1 };
}

/**
 * Split source into slide chunks on `***`, ignoring breaks inside code fences
 * or fenced divs (issue #117's `::: ... :::`, `@emiljs/core/render.ts`'s
 * `markdown-it-container` registration). The colon-fence stack mirrors that
 * plugin's own nesting rule (a fence line closes the innermost open fence
 * only if its colon count is >= the count that opened it, otherwise it opens
 * a new nested one) so a `***` or `---` written as ordinary content inside a
 * fenced div isn't mistaken for a slide break or frontmatter fence.
 */
function splitSlides(text: string): { text: string; startLine: number }[] {
  const lines = text.split('\n');
  const chunks: string[][] = [[]];
  // 0-based line in `text` where each chunk starts.
  const starts: number[] = [0];
  let inCode = false;
  const containerStack: number[] = [];

  for (const [n, line] of lines.entries()) {
    if (CODE_FENCE.test(line)) {
      inCode = !inCode;
      chunks[chunks.length - 1]!.push(line);
      continue;
    }
    if (!inCode) {
      const fenceMatch = CONTAINER_FENCE.exec(line);
      if (fenceMatch) {
        const count = fenceMatch[1]!.length;
        const top = containerStack[containerStack.length - 1];
        if (top != null && count >= top) {
          containerStack.pop();
        } else {
          containerStack.push(count);
        }
      }
    }
    if (!inCode && containerStack.length === 0 && SLIDE_BREAK.test(line)) {
      chunks.push([]);
      starts.push(n + 1);
      continue;
    }
    chunks[chunks.length - 1]!.push(line);
  }

  return chunks.map((c, i) => ({ text: c.join('\n'), startLine: starts[i]! }));
}

export function preparse(src: string): PreparseResult {
  const {
    frontmatter: document,
    rest,
    consumed: docLines,
  } = extractLeadingFrontmatter(src, 0);

  const slides = splitSlides(rest).map((chunk): RawSlide => {
    const {
      frontmatter,
      rest: body,
      consumed,
    } = extractLeadingFrontmatter(chunk.text, docLines + chunk.startLine);
    // `trim()` drops the blank lines above the body, so count them to keep
    // `line` pointing at the body's first real line.
    const blankAbove = /^\s*/.exec(body)![0].split('\n').length - 1;
    return {
      frontmatter,
      body: body.trim(),
      line: docLines + chunk.startLine + consumed + blankAbove + 1,
    };
  });

  return { document, slides };
}
