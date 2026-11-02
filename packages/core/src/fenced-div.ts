/**
 * The fenced-div block rule (`::: {.panes}` ... `:::`, issue #117).
 *
 * `markdown-it-container` finds a div's closing line by scanning every line for
 * a long-enough `:::`, so a `:::` line in the body of a code fence (a deck that
 * shows Quarto source) closed the div early (issue #501). This rule is that
 * plugin's own, with one change: the scan for the closing line steps over code
 * fences, so a fence is opaque to the div parser at any nesting depth. The
 * plugin is still what registers the renderer rules; this replaces only its
 * block rule (see `installFencedDivRule`).
 */
import type MarkdownIt from 'markdown-it';
import type StateBlock from 'markdown-it/lib/rules_block/state_block.mjs';

const COLON = 0x3a;
const BACKTICK = 0x60;
const TILDE = 0x7e;
const MIN_MARKERS = 3;

/** The run of `char` starting at `pos` (up to `max`), as a length. */
function runLength(
  state: StateBlock,
  pos: number,
  max: number,
  char: number,
): number {
  let end = pos;
  while (end < max && state.src.charCodeAt(end) === char) end++;
  return end - pos;
}

/**
 * Find the line of the `:::` that closes the div opened on `startLine` with
 * `markerCount` colons, or `endLine` when it is never closed (the div then runs
 * to the end of its parent, as before). `skipFences` steps over code fences.
 */
function findClose(
  state: StateBlock,
  startLine: number,
  endLine: number,
  markerCount: number,
  skipFences: boolean,
): { line: number; closed: boolean; openFence: boolean } {
  // The open code fence, when inside one: its character and opening length.
  let fence: { char: number; len: number } | null = null;

  for (let line = startLine + 1; line < endLine; line++) {
    const start = state.bMarks[line]! + state.tShift[line]!;
    const max = state.eMarks[line]!;

    // A non-empty line indented less than the container ends it (a lazy
    // continuation can't reach past it).
    if (start < max && state.sCount[line]! < state.blkIndent) {
      return { line, closed: false, openFence: fence !== null };
    }
    // A line indented 4+ columns is never a fence or a closing marker.
    if (state.sCount[line]! - state.blkIndent >= 4) continue;

    const char = state.src.charCodeAt(start);

    if (skipFences) {
      if (fence) {
        // Closes on the same character, at least as long, then spaces only.
        if (char === fence.char) {
          const len = runLength(state, start, max, char);
          if (len >= fence.len && state.skipSpaces(start + len) >= max) {
            fence = null;
          }
        }
        continue;
      }
      if (char === BACKTICK || char === TILDE) {
        const len = runLength(state, start, max, char);
        // A backtick fence's info string can't contain a backtick (CommonMark).
        const infoHasBacktick =
          char === BACKTICK && state.src.slice(start + len, max).includes('`');
        if (len >= 3 && !infoHasBacktick) {
          fence = { char, len };
          continue;
        }
      }
    }

    if (char !== COLON) continue;
    const len = runLength(state, start, max, COLON);
    if (len < markerCount) continue;
    if (state.skipSpaces(start + len) < max) continue;
    return { line, closed: true, openFence: false };
  }
  return { line: endLine, closed: false, openFence: fence !== null };
}

function fencedDiv(
  state: StateBlock,
  startLine: number,
  endLine: number,
  silent: boolean,
): boolean {
  const start = state.bMarks[startLine]! + state.tShift[startLine]!;
  const max = state.eMarks[startLine]!;

  if (state.src.charCodeAt(start) !== COLON) return false;
  const markerCount = runLength(state, start, max, COLON);
  if (markerCount < MIN_MARKERS) return false;

  const markup = state.src.slice(start, start + markerCount);
  const params = state.src.slice(start + markerCount, max);
  // A single generic wrapper: any fence line opens a div (see `createMarkdownIt`).
  if (silent) return true;

  let close = findClose(state, startLine, endLine, markerCount, true);
  // A code fence that never closes would swallow the div's own closing line, and
  // everything after it. Fall back to the plain scan so a half-typed fence stays
  // inside the div that was written around it.
  if (!close.closed && close.openFence) {
    close = findClose(state, startLine, endLine, markerCount, false);
  }
  const nextLine = close.line;

  const oldParent = state.parentType;
  const oldLineMax = state.lineMax;
  state.parentType = 'container' as StateBlock['parentType'];
  // Keeps lazy continuations from ever going past our end marker.
  state.lineMax = nextLine;

  const open = state.push('container_div_open', 'div', 1);
  open.markup = markup;
  open.block = true;
  open.info = params;
  open.map = [startLine, nextLine];

  state.md.block.tokenize(state, startLine + 1, nextLine);

  const closing = state.push('container_div_close', 'div', -1);
  closing.markup = close.closed
    ? state.src.slice(
        state.bMarks[nextLine]! + state.tShift[nextLine]!,
        state.eMarks[nextLine]!,
      )
    : '';
  closing.block = true;

  state.parentType = oldParent;
  state.lineMax = oldLineMax;
  state.line = nextLine + (close.closed ? 1 : 0);
  return true;
}

/** Swap `markdown-it-container`'s block rule for the fence-aware one. */
export function installFencedDivRule(md: MarkdownIt): void {
  md.block.ruler.at('container_div', fencedDiv, {
    alt: ['paragraph', 'reference', 'blockquote', 'list'],
  });
}
