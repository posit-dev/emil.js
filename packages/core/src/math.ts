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

interface EquationLabel {
  id?: string;
  classes: string[];
  number?: string;
}

/**
 * The `{#eq-x .class number=1}` span after a closing `$$` (SPEC A41): an id,
 * classes and the equation number, which Quarto's filters write because the
 * count is document-wide state a per-slide render cannot see. Anything else in
 * the braces is not a label, and the `$$` is then not a block.
 */
function parseLabel(text: string): EquationLabel | null {
  const match = /^\{([^{}]*)\}$/.exec(text);
  if (!match) return null;
  const label: EquationLabel = { classes: [] };
  const part =
    /\s*(?:#([^\s"=]+)|\.([^\s"=]+)|number=(?:"([^"]*)"|([^\s"]+)))/y;
  const body = match[1]!;
  let pos = 0;
  while (body.slice(pos).trim() !== '') {
    part.lastIndex = pos;
    const m = part.exec(body);
    if (!m) return null;
    if (m[1] !== undefined) label.id = m[1];
    else if (m[2] !== undefined) label.classes.push(m[2]);
    else label.number = m[3] ?? m[4];
    pos = part.lastIndex;
  }
  return label;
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
  let label: EquationLabel | null = null;
  for (; nextLine < endLine; nextLine++) {
    const from =
      nextLine === startLine
        ? first + 2
        : state.bMarks[nextLine]! + state.tShift[nextLine]!;
    const to = state.eMarks[nextLine]!;
    const text = state.src.slice(from, to);
    const close = text.indexOf('$$');
    if (close !== -1 && !isEscaped(text, close, 0)) {
      // Only whitespace, or one `{#label}` attribute span, may follow the
      // closing `$$` on its line.
      const rest = text.slice(close + 2).trim();
      if (rest !== '') {
        label = parseLabel(rest);
        if (!label) return false;
      }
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
  if (label) {
    if (label.id) token.attrSet('id', label.id);
    if (label.classes.length) token.attrSet('class', label.classes.join(' '));
    if (label.number !== undefined) token.meta = { number: label.number };
  }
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
    const number = token.meta?.number as string | undefined;
    const numberHtml =
      number === undefined
        ? ''
        : `<span class="emiljs-equation-number">(${md.utils.escapeHtml(number)})</span>\n`;
    // Hooked: the formula in a wrapper that carries the block anchor (the same
    // shape as a top-level `{=html}` fence, SPEC A34). Not hooked: the source as a
    // paragraph, which is what the text was before detection existed.
    if (html !== undefined) {
      if (number !== undefined) token.attrJoin('class', 'emiljs-equation');
      return `<div${slf.renderAttrs(token)}>\n${html}\n${numberHtml}</div>\n`;
    }
    const source = sourceOf(token.markup, token.content, true);
    const suffix = number === undefined ? '' : ` (${number})`;
    return `<p${slf.renderAttrs(token)}>${md.utils.escapeHtml(source + suffix)}</p>\n`;
  };

  md.renderer.rules.math_inline = inline;
  md.renderer.rules.math_block = block;
}
