/**
 * `$...$` and `$$...$$` math delimiters (SPEC A36), as a markdown-it plugin.
 *
 * Detection follows Pandoc's `tex_math_dollars` rules, so a document means the
 * same thing here as it does to Quarto: an opening `$` has a non-space right
 * after it, a closing `$` has a non-space right before it and no digit right
 * after it (so `$5 and $10` is currency, not a formula), `\$` is a literal
 * dollar, and `$$...$$` is display math wherever it appears. Core renders no
 * math itself: each formula goes to the `renderMath` hook, and with no hook (or
 * a hook that declines) the original source text is emitted, so detection alone
 * never changes what a deck without a math renderer shows.
 */
import type MarkdownIt from 'markdown-it';
import type { RenderRule } from 'markdown-it/lib/renderer.mjs';
import type StateBlock from 'markdown-it/lib/rules_block/state_block.mjs';
import type StateInline from 'markdown-it/lib/rules_inline/state_inline.mjs';

/** Renders one formula, or returns `undefined` to leave its source as text. */
export type RenderMath = (
  tex: string,
  displayMode: boolean,
) => string | undefined;

/** What the renderer rules read off markdown-it's `env`. */
export interface MathEnv {
  renderMath?: RenderMath;
}

const DOLLAR = 0x24;
const BACKSLASH = 0x5c;

function isSpace(code: number): boolean {
  return code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0d;
}

function isDigit(code: number): boolean {
  return code >= 0x30 && code <= 0x39;
}

/** True when the character at `pos` is escaped by an odd run of backslashes. */
function isEscaped(src: string, pos: number, floor: number): boolean {
  let run = 0;
  for (let p = pos - 1; p >= floor && src.charCodeAt(p) === BACKSLASH; p--) {
    run++;
  }
  return run % 2 === 1;
}

function mathInline(state: StateInline, silent: boolean): boolean {
  const src = state.src;
  const start = state.pos;
  if (src.charCodeAt(start) !== DOLLAR) return false;
  const display = src.charCodeAt(start + 1) === DOLLAR;
  const open = display ? 2 : 1;
  const bodyStart = start + open;
  if (bodyStart >= state.posMax) return false;
  // An opening single `$` needs a non-space after it.
  if (!display && isSpace(src.charCodeAt(bodyStart))) return false;

  let end = bodyStart;
  for (;;) {
    end = src.indexOf('$', end);
    if (end === -1 || end >= state.posMax) return false;
    if (isEscaped(src, end, bodyStart)) {
      end++;
      continue;
    }
    if (display) {
      if (src.charCodeAt(end + 1) === DOLLAR) break;
      end++;
      continue;
    }
    // A closing single `$`: non-space before it, no digit after it.
    if (
      end > bodyStart &&
      !isSpace(src.charCodeAt(end - 1)) &&
      !isDigit(src.charCodeAt(end + 1))
    ) {
      break;
    }
    end++;
  }
  if (end === bodyStart) return false;

  if (!silent) {
    const token = state.push('math_inline', '', 0);
    token.content = src.slice(bodyStart, end);
    token.markup = display ? '$$' : '$';
    token.meta = { display };
  }
  state.pos = end + open;
  return true;
}

/**
 * `$$` on a line of its own through a closing `$$` that ends a line: a display
 * formula that is a whole block, so it can be anchored (SPEC A12) and moved like
 * any other block. A `$$...$$` followed by more text on its last line is not a
 * block: the inline rule reads it, inside the paragraph.
 */
function mathBlock(
  state: StateBlock,
  startLine: number,
  endLine: number,
  silent: boolean,
): boolean {
  if (state.sCount[startLine]! - state.blkIndent >= 4) return false;
  const first = state.bMarks[startLine]! + state.tShift[startLine]!;
  if (state.src.slice(first, first + 2) !== '$$') return false;

  let nextLine = startLine;
  let content = '';
  let found = false;
  for (; nextLine < endLine; nextLine++) {
    const from =
      nextLine === startLine
        ? first + 2
        : state.bMarks[nextLine]! + state.tShift[nextLine]!;
    const to = state.eMarks[nextLine]!;
    const text = state.src.slice(from, to);
    const close = text.indexOf('$$');
    if (close !== -1 && !isEscaped(text, close, 0)) {
      // Only whitespace may follow the closing `$$` on its line.
      if (text.slice(close + 2).trim() !== '') return false;
      content += text.slice(0, close);
      found = true;
      break;
    }
    content += text + '\n';
  }
  if (!found || content.trim() === '') return false;
  if (silent) return true;

  const token = state.push('math_block', '', 0);
  token.content = content.replace(/^\n+|\n+$/g, '');
  token.markup = '$$';
  token.map = [startLine, nextLine + 1];
  token.block = true;
  state.line = nextLine + 1;
  return true;
}

function sourceOf(markup: string, content: string, block: boolean): string {
  return block
    ? `${markup}\n${content}\n${markup}`
    : `${markup}${content}${markup}`;
}

export function markdownItMath(md: MarkdownIt): void {
  // Before `escape`, so a `$` is seen at its own position; `\$` is still taken by
  // `escape` first when the backslash comes before it.
  md.inline.ruler.before('escape', 'math_inline', mathInline);
  md.block.ruler.before('fence', 'math_block', mathBlock, {
    alt: ['paragraph', 'reference', 'blockquote', 'list'],
  });

  const inline: RenderRule = (tokens, idx, _options, env: MathEnv) => {
    const token = tokens[idx]!;
    const html = env.renderMath?.(token.content, token.meta.display === true);
    return (
      html ?? md.utils.escapeHtml(sourceOf(token.markup, token.content, false))
    );
  };

  const block: RenderRule = (tokens, idx, _options, env: MathEnv, slf) => {
    const token = tokens[idx]!;
    const html = env.renderMath?.(token.content, true);
    // Hooked: the formula in a wrapper that carries the block anchor (the same
    // shape as a top-level `{=html}` fence, SPEC A34). Not hooked: the source as a
    // paragraph, which is what the text was before detection existed.
    if (html !== undefined) {
      return `<div${slf.renderAttrs(token)}>\n${html}\n</div>\n`;
    }
    const source = sourceOf(token.markup, token.content, true);
    return `<p${slf.renderAttrs(token)}>${md.utils.escapeHtml(source)}</p>\n`;
  };

  md.renderer.rules.math_inline = inline;
  md.renderer.rules.math_block = block;
}
