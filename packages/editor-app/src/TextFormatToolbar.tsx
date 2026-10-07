/**
 * The contextual text-formatting toolbar (plan: contextual-formatting-toolbar,
 * phase 2). Renders only while a text block is actively `contentEditable`
 * (`BlockTextEditor`'s rich-edit path -- see `ContextualToolbar`), so every
 * command here targets `document.activeElement`/`window.getSelection()`
 * directly, the same live DOM node `BlockTextEditor` made editable, rather
 * than needing its own reference to that node or a round-trip through
 * `useEmilDeck`. `BlockTextEditor` picks up whatever's in that DOM node again
 * on blur (`elementToMarkdown`), so a command here needs no separate commit
 * step of its own.
 *
 * Every button runs its command from `mousedown` (see `toolbarActivation.ts`
 * for why), never letting focus leave the contentEditable element -- if it
 * did, `BlockTextEditor`'s blur handler would exit edit mode before the
 * command ever ran. Formatting commands themselves (Bold/Italic/
 * Strikethrough/Link) use `document.execCommand`, matching the project's
 * plan decision; inline code has no native command, so it directly
 * wraps/unwraps the current `Range` in a `<code>` element. Alignment is not a
 * `execCommand('justify…')` call at all -- since each editable block here is
 * always a single element, setting `style.textAlign` directly on it (read
 * back out by `elementToMarkdown`'s `markdown-it-attrs` marker, see
 * `richText.ts`) is simpler and far more predictable across engines than
 * relying on `execCommand`'s DOM output for justify commands.
 */
import { useEffect, useReducer } from 'react';
import { FONT_SIZE_STEPS, isAlignableElement } from '@emiljs/editor';
import { activateOn } from './toolbarActivation.js';

type Align = 'left' | 'center' | 'right';

function activeEditable(): HTMLElement | null {
  const el = document.activeElement;
  return el instanceof HTMLElement && el.isContentEditable ? el : null;
}

/** `execCommand`/`queryCommandState` aren't implemented in every test/embedding environment; treat "unsupported" the same as "no-op"/"inactive" rather than throwing. */
function runCommand(command: string, value?: string): void {
  try {
    document.execCommand(command, false, value);
  } catch {
    // Best-effort: formatting commands are a progressive enhancement over
    // plain typing, not something an edit can fail without.
  }
}

function commandState(command: string): boolean {
  try {
    return document.queryCommandState(command);
  } catch {
    return false;
  }
}

function elementAtSelection(): Element | null {
  const selection = window.getSelection();
  const node = selection?.anchorNode ?? null;
  if (!node) return null;
  return node.nodeType === Node.ELEMENT_NODE
    ? (node as Element)
    : node.parentElement;
}

function isInlineCodeActive(): boolean {
  return elementAtSelection()?.closest('code') != null;
}

function isLinkActive(): boolean {
  return elementAtSelection()?.closest('a') != null;
}

/** Wraps the current selection's contents in a `<code>` element, or unwraps it if the selection is already inside one -- there's no `execCommand` for inline code. */
function toggleInlineCode(): void {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return;
  const range = selection.getRangeAt(0);

  const existing = elementAtSelection()?.closest('code') ?? null;
  if (existing) {
    const parent = existing.parentNode;
    if (!parent) return;
    while (existing.firstChild)
      parent.insertBefore(existing.firstChild, existing);
    parent.removeChild(existing);
    return;
  }

  if (range.collapsed) return; // Nothing selected to wrap.
  const code = document.createElement('code');
  code.appendChild(range.extractContents());
  range.insertNode(code);
  selection.removeAllRanges();
  const newRange = document.createRange();
  newRange.selectNodeContents(code);
  selection.addRange(newRange);
}

function toggleLink(): void {
  if (isLinkActive()) {
    runCommand('unlink');
    return;
  }
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return;
  const url = window.prompt('Link URL');
  if (!url) return;
  runCommand('createLink', url);
}

function toggleAlign(align: Align): void {
  const el = activeEditable();
  if (!el || !isAlignableElement(el)) return;
  el.style.textAlign = el.style.textAlign === align ? '' : align;
}

/** Steps the editable block's font size one notch along `FONT_SIZE_STEPS` (clamped at either end); the unset default (`''`) is the middle notch. */
function stepFontSize(direction: -1 | 1): void {
  const el = activeEditable();
  if (!el || !isAlignableElement(el)) return;
  const current = FONT_SIZE_STEPS.indexOf(
    el.style.fontSize as (typeof FONT_SIZE_STEPS)[number],
  );
  const index = current === -1 ? FONT_SIZE_STEPS.indexOf('') : current;
  const next = Math.min(
    FONT_SIZE_STEPS.length - 1,
    Math.max(0, index + direction),
  );
  el.style.fontSize = FONT_SIZE_STEPS[next]!;
}

export function TextFormatToolbar({
  anchor,
}: {
  anchor: string;
}): React.JSX.Element {
  // No command's active/pressed state (bold/italic/.../alignment) is React
  // state -- it all lives on the live DOM node and the browser's own
  // Selection -- so this only needs a re-render trigger, fired on every
  // selection change, to keep pressed states current as the caret moves.
  // `focusin` covers a gap `selectionchange` alone doesn't: `BlockTextEditor`
  // focuses the block from its own layout effect, which runs *after* this
  // component's own initial render in the same commit, so without a
  // `focusin` listener this would render disabled/inactive once and never
  // notice the block actually became editable.
  const [, forceUpdate] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    function onChange(): void {
      forceUpdate();
    }
    document.addEventListener('selectionchange', onChange);
    document.addEventListener('focusin', onChange);
    return () => {
      document.removeEventListener('selectionchange', onChange);
      document.removeEventListener('focusin', onChange);
    };
  }, []);

  function run(fn: () => void): ReturnType<typeof activateOn> {
    return activateOn(() => {
      fn();
      forceUpdate();
    });
  }

  const editable = activeEditable();
  const alignable = editable != null && isAlignableElement(editable);
  const align = editable?.style.textAlign as Align | '' | undefined;
  // `execCommand('indent'/'outdent')` on a non-list block (e.g. a paragraph)
  // is browser-defined and inconsistent (some wrap it in a `<blockquote>`
  // instead of anything list-like) -- only offered for an actual list, where
  // its effect (nesting/un-nesting the current item) is unambiguous.
  const isList = editable?.tagName === 'UL' || editable?.tagName === 'OL';

  return (
    <div
      role="toolbar"
      aria-label="Text formatting"
      data-anchor={anchor}
      style={{ display: 'flex', gap: '0.25rem', alignItems: 'center' }}
    >
      <button
        type="button"
        aria-label="Bold"
        aria-pressed={commandState('bold')}
        {...run(() => runCommand('bold'))}
      >
        <strong>B</strong>
      </button>
      <button
        type="button"
        aria-label="Italic"
        aria-pressed={commandState('italic')}
        {...run(() => runCommand('italic'))}
      >
        <em>I</em>
      </button>
      <button
        type="button"
        aria-label="Strikethrough"
        aria-pressed={commandState('strikeThrough')}
        {...run(() => runCommand('strikeThrough'))}
      >
        <s>S</s>
      </button>
      <button
        type="button"
        aria-label="Inline code"
        aria-pressed={isInlineCodeActive()}
        {...run(toggleInlineCode)}
      >
        <code>{'</>'}</code>
      </button>
      <button
        type="button"
        aria-label="Link"
        aria-pressed={isLinkActive()}
        {...run(toggleLink)}
      >
        Link
      </button>
      <button
        type="button"
        aria-label="Align left"
        aria-pressed={align === 'left'}
        disabled={!alignable}
        {...run(() => toggleAlign('left'))}
      >
        ⇤
      </button>
      <button
        type="button"
        aria-label="Align center"
        aria-pressed={align === 'center'}
        disabled={!alignable}
        {...run(() => toggleAlign('center'))}
      >
        ⇔
      </button>
      <button
        type="button"
        aria-label="Align right"
        aria-pressed={align === 'right'}
        disabled={!alignable}
        {...run(() => toggleAlign('right'))}
      >
        ⇥
      </button>
      <button
        type="button"
        aria-label="Decrease font size"
        disabled={!alignable || editable?.style.fontSize === FONT_SIZE_STEPS[0]}
        {...run(() => stepFontSize(-1))}
      >
        A-
      </button>
      <button
        type="button"
        aria-label="Increase font size"
        disabled={
          !alignable ||
          editable?.style.fontSize ===
            FONT_SIZE_STEPS[FONT_SIZE_STEPS.length - 1]
        }
        {...run(() => stepFontSize(1))}
      >
        A+
      </button>
      <button
        type="button"
        aria-label="Outdent list item"
        disabled={!isList}
        {...run(() => runCommand('outdent'))}
      >
        ⇱
      </button>
      <button
        type="button"
        aria-label="Indent list item"
        disabled={!isList}
        {...run(() => runCommand('indent'))}
      >
        ⇲
      </button>
    </div>
  );
}
