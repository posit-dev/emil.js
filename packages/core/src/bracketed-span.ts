/**
 * Pandoc's bracketed spans, `[text]{style="color: red"}` (SPEC A43), as a
 * markdown-it plugin.
 *
 * Only the `[text]` half is parsed here: it becomes a `span_open`/`span_close`
 * pair around the inline content, and the `{...}` that follows is left as text
 * for `markdown-it-attrs` to read onto the span, as it does for any closing
 * inline token. That keeps one attribute parser (and one set of rules about
 * quoting) for every element. A bracket pair not followed by a `{...}` is left
 * for the link rules, so `[text]` and `[text](url)` mean what they always did.
 */
import type MarkdownIt from 'markdown-it';
import type StateInline from 'markdown-it/lib/rules_inline/state_inline.mjs';

const OPEN_BRACKET = 0x5b;
const OPEN_BRACE = 0x7b;
const EQUALS = 0x3d;

function bracketedSpan(state: StateInline, silent: boolean): boolean {
  const start = state.pos;
  if (state.src.charCodeAt(start) !== OPEN_BRACKET) return false;

  const labelEnd = state.md.helpers.parseLinkLabel(state, start, false);
  // An empty label has nothing to style.
  if (labelEnd < 0 || labelEnd === start + 1) return false;

  const braceStart = labelEnd + 1;
  if (braceStart >= state.posMax) return false;
  if (state.src.charCodeAt(braceStart) !== OPEN_BRACE) return false;
  // `{=html}` is Pandoc's raw-inline marker, not an attribute list.
  if (state.src.charCodeAt(braceStart + 1) === EQUALS) return false;
  const braceEnd = state.src.indexOf('}', braceStart + 1);
  if (braceEnd < 0 || braceEnd >= state.posMax) return false;

  // Skipping ahead (silent) declines, so the one-character `[` the text rule
  // takes is what the link rule's label scan sees. A span taken whole there
  // would read as a nested link and fail `[[x]{.a}](url)`, a span inside a link.
  if (silent) return false;

  const open = state.push('span_open', 'span', 1);
  open.markup = '[';

  const oldMax = state.posMax;
  state.pos = start + 1;
  state.posMax = labelEnd;
  state.md.inline.tokenize(state);
  state.posMax = oldMax;

  const close = state.push('span_close', 'span', -1);
  close.markup = ']';
  state.pos = braceStart;
  return true;
}

export function markdownItBracketedSpan(md: MarkdownIt): void {
  md.inline.ruler.before('link', 'bracketed_span', bracketedSpan);
}
