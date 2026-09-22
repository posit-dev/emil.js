/**
 * The preparser. Lifts `---`-fenced YAML frontmatter out by position and splits
 * the deck into slides on `***`, before any Markdown parsing runs (DESIGN 5.3).
 *
 * This step exists because stock CommonMark/Pandoc will not read mid-document
 * metadata and would mis-parse a `---` fence as a setext heading. Splitting on
 * `***` (never `---`) and lifting fences here avoids that collision entirely.
 */
import { parse as parseYaml } from 'yaml';

export type FrontmatterBlock = Record<string, unknown> | null;

export interface RawSlide {
  /** Per-slide frontmatter (a leading `---` fence in the slide), or null. */
  frontmatter: FrontmatterBlock;
  /** The slide's Markdown body, with any leading frontmatter fence removed. */
  body: string;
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
function extractLeadingFrontmatter(text: string): {
  frontmatter: FrontmatterBlock;
  rest: string;
} {
  const lines = text.split('\n');
  let i = 0;
  while (i < lines.length && BLANK.test(lines[i]!)) i++;

  if (i >= lines.length || !FENCE.test(lines[i]!)) {
    return { frontmatter: null, rest: text };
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
    return { frontmatter: null, rest: text };
  }

  const yamlSource = lines.slice(i + 1, close).join('\n');
  const parsed = parseYaml(yamlSource) as unknown;
  const frontmatter =
    parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  const rest = lines.slice(close + 1).join('\n');
  return { frontmatter, rest };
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
function splitSlides(text: string): string[] {
  const lines = text.split('\n');
  const chunks: string[][] = [[]];
  let inCode = false;
  const containerStack: number[] = [];

  for (const line of lines) {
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
      continue;
    }
    chunks[chunks.length - 1]!.push(line);
  }

  return chunks.map((c) => c.join('\n'));
}

export function preparse(src: string): PreparseResult {
  const { frontmatter: document, rest } = extractLeadingFrontmatter(src);

  const slides = splitSlides(rest).map((chunk): RawSlide => {
    const { frontmatter, rest: body } = extractLeadingFrontmatter(chunk);
    return { frontmatter, body: body.trim() };
  });

  return { document, slides };
}
