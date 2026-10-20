/**
 * Reading and writing a slide's speaker notes (SPEC A42) in its Markdown
 * source, for tools that edit them (the editor's notes pane). The source of
 * truth stays the `::: notes` fenced div in the slide: these helpers find the
 * top-level notes blocks through `inspectSlide`, so they agree with the parser
 * on what a notes block is, and rewrite only those lines.
 */
import { inspectSlide } from './render.js';

/**
 * A top-level notes block's lines. `start` is its opening fence, `contentEnd`
 * the line after its last content line, and `end` the line after the whole
 * block (its closing fence included, when it has one: a fence left open runs to
 * the end of the slide, and the parser accepts that).
 */
interface NotesBlock {
  start: number;
  contentEnd: number;
  end: number;
}

const CLOSING_FENCE = /^\s*:{3,}\s*$/;
const COLON_FENCE = /^\s*(:{3,})/;

function notesBlocks(source: string, lines: string[]): NotesBlock[] {
  return inspectSlide(source)
    .blocks.filter((b) => b.kind === 'div' && b.classes.includes('notes'))
    .map((b) => {
      // The parser's `endLine` is the closing fence's own line.
      const closed = CLOSING_FENCE.test(lines[b.endLine] ?? '');
      return {
        start: b.startLine,
        contentEnd: b.endLine,
        end: b.endLine + (closed ? 1 : 0),
      };
    });
}

/**
 * The slide's speaker notes as Markdown: every top-level `::: notes` block's
 * content, joined by a blank line, or `''` when there are none.
 */
export function slideNotes(source: string): string {
  // A notes block names its class, so a source without the word has none: skip
  // the parse, which a filmstrip asks for on every slide.
  if (!source.includes('notes')) return '';
  const lines = source.split('\n');
  return notesBlocks(source, lines)
    .map((block) =>
      lines
        .slice(block.start + 1, block.contentEnd)
        .join('\n')
        .trim(),
    )
    .filter(Boolean)
    .join('\n\n');
}

/** Whether the slide has any speaker notes. */
export function hasSlideNotes(source: string): boolean {
  return slideNotes(source) !== '';
}

/**
 * `source` with its speaker notes replaced by `notes` (Markdown). The first
 * notes block keeps its place and its own fence line (so an authored `{#id}` or
 * extra class survives) and takes the new content; further notes blocks are
 * folded into it and removed. With no notes block, one is appended at the end of
 * the slide. Empty `notes` removes them all. A fence is made longer when the
 * notes themselves contain a `:::` line, so they cannot close it early.
 */
export function setSlideNotes(source: string, notes: string): string {
  const text = notes.replace(/\r\n?/g, '\n').trim();
  const lines = source.split('\n');
  const blocks = notesBlocks(source, lines);

  if (!text) {
    // Back to front, so the line numbers still to be visited stay valid. A
    // blank line left doubled by the removal goes with the block.
    for (const block of [...blocks].reverse()) {
      let from = block.start;
      if (
        lines[from - 1]?.trim() === '' &&
        (lines[block.end] === undefined || lines[block.end]!.trim() === '')
      ) {
        from -= 1;
      }
      lines.splice(from, block.end - from);
    }
    return lines.join('\n');
  }

  const longest = Math.max(
    0,
    ...text.split('\n').map((l) => COLON_FENCE.exec(l)?.[1]?.length ?? 0),
  );
  const fence = ':'.repeat(Math.max(3, longest + 1));
  const first = blocks[0];
  if (!first) {
    const body = source.replace(/\s+$/, '');
    const block = `${fence} notes\n${text}\n${fence}\n`;
    return body ? `${body}\n\n${block}` : block;
  }

  const open =
    longest >= (COLON_FENCE.exec(lines[first.start] ?? '')?.[1]?.length ?? 3)
      ? `${fence} notes`
      : lines[first.start]!;
  const close = open.match(COLON_FENCE)?.[1] ?? fence;
  const replacement = [open, ...text.split('\n'), close];
  for (const block of [...blocks.slice(1)].reverse()) {
    let from = block.start;
    if (lines[from - 1]?.trim() === '') from -= 1;
    lines.splice(from, block.end - from);
  }
  lines.splice(first.start, first.end - first.start, ...replacement);
  return lines.join('\n');
}
