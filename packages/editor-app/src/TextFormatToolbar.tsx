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
 * wraps/unwraps the current `Range` in a `<code>` element. Underline, text
 * color and highlight are styled `<span>`s (`inlineStyle.ts`) rather than
 * `execCommand('underline'/'foreColor'/'hiliteColor')`, whose markup differs
 * per engine (`<u>`, `<font color>`, ...); a span is what the Markdown side
 * (`[text]{style="..."}`, SPEC A43) means. Alignment is not a
 * `execCommand('justify…')` call at all -- since each editable block here is
 * always a single element, setting `style.textAlign` directly on it (read
 * back out by `elementToMarkdown`'s `markdown-it-attrs` marker, see
 * `richText.ts`) is simpler and far more predictable across engines than
 * relying on `execCommand`'s DOM output for justify commands.
 */
import { useEffect, useReducer, useRef, useState } from 'react';
import {
  BLOCK_TYPE_ATTR,
  BLOCK_TYPE_EVENT,
  BLOCK_TYPES,
  ColorPicker,
  blockTypeOfTag,
  isAlignableElement,
  useThemeSwatches,
  type BlockType,
} from '@emiljs/editor';
import { applyInlineStyle, inlineStyleAt } from './inlineStyle.js';
import { BAR_ROWS, OverflowBar } from './overflow/bar.js';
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

/** The live selection's range, when it is inside `root`. */
function selectionRangeIn(root: HTMLElement): Range | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  return root.contains(range.commonAncestorContainer) ? range : null;
}

function selectRange(range: Range): void {
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/** Set (or, with `null`, remove) an inline style on the selection; see `applyInlineStyle`. */
function styleSelection(property: string, value: string | null): void {
  const el = activeEditable();
  const range = el && selectionRangeIn(el);
  if (!el || !range) return;
  const next = applyInlineStyle(el, range, property, value);
  if (next) selectRange(next);
}

function isUnderlineActive(root: HTMLElement | null): boolean {
  const node = window.getSelection()?.anchorNode ?? null;
  return (
    root != null &&
    inlineStyleAt(root, node, 'text-decoration').includes('underline')
  );
}

function clearTextStyle(): void {
  for (const property of ['color', 'background-color', 'text-decoration']) {
    styleSelection(property, null);
  }
}

/**
 * A color box for an inline text style (`color`, or `background-color` for the
 * highlight). Like `FontSizeInput` it is a real `<input>`, so it takes focus
 * from the block (`data-emiljs-keep-editing`) and with it the document
 * selection: the range is saved as the box is pressed or focused and the pick
 * is applied to that range, not to whatever is selected by then. Any CSS color
 * works in the Markdown; the box is the shared `ColorPicker` (issue #472),
 * which writes `#rrggbb`.
 */
function ColorInput({
  label,
  property,
  initial,
  target,
}: {
  label: string;
  property: string;
  initial: string;
  target: HTMLElement | null;
}): React.JSX.Element {
  const saved = useRef<Range | null>(null);
  const [color, setColor] = useState(initial);
  const swatches = useThemeSwatches(() => target, [target]);

  function remember(): void {
    const range = target && selectionRangeIn(target);
    if (range) saved.current = range.cloneRange();
  }

  return (
    <ColorPicker
      label={label}
      value={color}
      swatches={swatches}
      keepEditing
      disabled={target == null}
      onTriggerPress={remember}
      onChange={(hex) => {
        setColor(hex);
        if (!target || !saved.current) return;
        const next = applyInlineStyle(target, saved.current, property, hex);
        if (next) saved.current = next;
      }}
    />
  );
}

function toggleAlign(align: Align): void {
  const el = activeEditable();
  if (!el || !isAlignableElement(el)) return;
  el.style.textAlign = el.style.textAlign === align ? '' : align;
}

const FONT_SIZE_MIN = 0.5;
const FONT_SIZE_MAX = 9;

/** The block's current font size as a number of `em` (1 when unset or not in `em`). */
function currentFontSize(el: HTMLElement | null): number {
  const match = el?.style.fontSize.match(/^(\d(?:\.\d+)?)em$/);
  return match ? Number(match[1]) : 1;
}

/**
 * A number box for the block's font size, in `em` (a multiple of the theme's
 * own size; 1 is the unset default). Unlike the buttons, an `<input>` has to
 * take focus, so the editable block blurs while it's used: it carries
 * `data-emiljs-keep-editing`, which `BlockTextEditor`'s blur handler treats as
 * "still editing". The value applies on Enter or blur, not per keystroke, so
 * typing `1.4` doesn't pass through a size of `1` on the way, and focus goes
 * back to the block afterward.
 */
function FontSizeInput({
  target,
}: {
  target: HTMLElement | null;
}): React.JSX.Element {
  const [draft, setDraft] = useState<string | null>(null);

  function apply(): void {
    const value = Number(draft);
    setDraft(null);
    if (!target || draft == null || draft.trim() === '' || Number.isNaN(value))
      return;
    const size = Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, value));
    // 1em is the unset default, never written out.
    target.style.fontSize = size === 1 ? '' : `${Number(size.toFixed(2))}em`;
  }

  return (
    <input
      type="number"
      aria-label="Font size"
      data-emiljs-keep-editing=""
      min={FONT_SIZE_MIN}
      max={FONT_SIZE_MAX}
      step={0.1}
      style={{ width: '4.5rem' }}
      disabled={target == null || !isAlignableElement(target)}
      value={draft ?? currentFontSize(target)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={apply}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === 'Escape') {
          e.preventDefault();
          if (e.key === 'Escape') setDraft(null);
          else apply();
          target?.focus();
        }
      }}
    />
  );
}

const BLOCK_TYPE_LABELS: Record<BlockType, string> = {
  paragraph: 'Paragraph',
  h1: 'Heading 1',
  h2: 'Heading 2',
  h3: 'Heading 3',
  h4: 'Heading 4',
  h5: 'Heading 5',
  h6: 'Heading 6',
  blockquote: 'Quote',
};

/**
 * The block-type dropdown (issue #215). Choosing a type marks the block with
 * `BLOCK_TYPE_ATTR` and signals it (`BLOCK_TYPE_EVENT`): `BlockTextEditor`
 * commits the block rewritten as the new type (one undo step) and keeps
 * editing it, so the toolbar stays mounted and focus returns to the block.
 * Like the font-size box it is a real form control that takes focus, hence
 * `data-emiljs-keep-editing`. Lists, code and tables are not offered.
 */
function BlockTypeSelect({
  target,
}: {
  target: HTMLElement | null;
}): React.JSX.Element {
  const current = target ? blockTypeOfTag(target.tagName) : null;
  return (
    <select
      aria-label="Block type"
      data-emiljs-keep-editing=""
      disabled={target == null || current == null}
      value={current ?? 'paragraph'}
      onChange={(e) => {
        const type = e.target.value as BlockType;
        if (!target || type === current) return;
        target.setAttribute(BLOCK_TYPE_ATTR, type);
        target.dispatchEvent(new Event(BLOCK_TYPE_EVENT));
      }}
    >
      {BLOCK_TYPES.map((type) => (
        <option key={type} value={type}>
          {BLOCK_TYPE_LABELS[type]}
        </option>
      ))}
    </select>
  );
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

  // While the font-size box has focus the block isn't `document.activeElement`
  // (see `FontSizeInput`), so remember the last one that was: the toolbar keeps
  // acting on it until the block really exits edit mode (`contenteditable`
  // removed) rather than disabling itself the moment the box is clicked.
  const lastEditable = useRef<HTMLElement | null>(null);
  const active = activeEditable();
  if (active) lastEditable.current = active;
  const remembered = lastEditable.current;
  const editable =
    active ??
    (remembered?.isConnected && remembered.isContentEditable
      ? remembered
      : null);
  const alignable = editable != null && isAlignableElement(editable);
  const align = editable?.style.textAlign as Align | '' | undefined;
  // `execCommand('indent'/'outdent')` on a non-list block (e.g. a paragraph)
  // is browser-defined and inconsistent (some wrap it in a `<blockquote>`
  // instead of anything list-like) -- only offered for an actual list, where
  // its effect (nesting/un-nesting the current item) is unambiguous.
  const isList = editable?.tagName === 'UL' || editable?.tagName === 'OL';

  return (
    <OverflowBar
      role="toolbar"
      aria-label="Text formatting"
      data-anchor={anchor}
      moreLabel="More text formatting"
      rows={BAR_ROWS}
    >
      <BlockTypeSelect target={editable} />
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
        aria-label="Underline"
        aria-pressed={isUnderlineActive(editable)}
        {...run(() =>
          styleSelection(
            'text-decoration',
            isUnderlineActive(activeEditable()) ? null : 'underline',
          ),
        )}
      >
        <u>U</u>
      </button>
      <ColorInput
        label="Text color"
        property="color"
        initial="#d62728"
        target={editable}
      />
      <ColorInput
        label="Highlight color"
        property="background-color"
        initial="#ffff00"
        target={editable}
      />
      <button
        type="button"
        aria-label="Clear text styling"
        {...run(clearTextStyle)}
      >
        ⌫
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
      <FontSizeInput target={editable} />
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
    </OverflowBar>
  );
}
