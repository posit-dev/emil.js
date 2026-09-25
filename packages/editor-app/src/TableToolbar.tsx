/**
 * The contextual table toolbar (plan: contextual-formatting-toolbar, phase
 * 2). A table is never made `contentEditable` (`BlockTextEditor` overlays a
 * plain `<textarea>` on it instead, editing its raw GFM-table Markdown --
 * see that module's doc comment for why), so unlike `TextFormatToolbar`
 * these controls mutate `document.activeElement`'s `.value` as a Markdown
 * string directly rather than the DOM. `BlockTextEditor` picks up whatever's
 * in the textarea again on blur, so a command here needs no separate commit
 * step.
 *
 * Renders (per `ContextualToolbar`) as soon as a table is merely *selected*,
 * not just while its textarea editor is open -- but row/column edits only
 * make sense once that textarea exists, so the buttons stay disabled (with
 * an explanatory hint) until the table is actually being edited.
 *
 * There's no per-cursor "which column is this" tracking (the textarea holds
 * plain text, and mapping a caret offset back to "column 2" reliably would
 * need a much fuller Markdown-table-aware text editor than this); row/column
 * insert-delete always act at the end of the table, and alignment always
 * applies to every column at once, rather than offering a false precision
 * this toolbar can't actually deliver yet.
 */
import { useEffect, useReducer } from 'react';
import { activateOn } from './toolbarActivation.js';

type Align = 'left' | 'center' | 'right';

function activeTableTextarea(): HTMLTextAreaElement | null {
  return document.activeElement instanceof HTMLTextAreaElement
    ? document.activeElement
    : null;
}

function tableLines(value: string): string[] {
  return value.split('\n').filter((line) => line.trim().length > 0);
}

/** Splits a `| a | b |`-shaped row into its cells, honoring `\|`-escaped literal pipes (mirrors `richText.ts`'s `cellMarkdown` escaping, in reverse). */
function splitRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells: string[] = [];
  let current = '';
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '\\' && trimmed[i + 1] === '|') {
      current += '|';
      i++;
    } else if (ch === '|') {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function joinRow(cells: string[]): string {
  return `| ${cells.map((cell) => cell.replace(/\|/g, '\\|')).join(' | ')} |`;
}

function addRow(value: string): string {
  const lines = tableLines(value);
  if (lines.length < 2) return value; // Not a well-formed header+alignment table yet.
  const colCount = splitRow(lines[0]!).length;
  return [...lines, joinRow(new Array(colCount).fill(''))].join('\n');
}

function deleteRow(value: string): string {
  const lines = tableLines(value);
  if (lines.length <= 2) return value; // Always keep the header + alignment row.
  return lines.slice(0, -1).join('\n');
}

function addColumn(value: string): string {
  const lines = tableLines(value);
  if (lines.length < 2) return value;
  return lines
    .map((line, i) => joinRow([...splitRow(line), i === 1 ? ':---' : '']))
    .join('\n');
}

function deleteColumn(value: string): string {
  const lines = tableLines(value);
  if (lines.length < 2) return value;
  if (splitRow(lines[0]!).length <= 1) return value; // Always keep at least one column.
  return lines.map((line) => joinRow(splitRow(line).slice(0, -1))).join('\n');
}

const ALIGN_MARKER: Record<Align, string> = {
  left: ':---',
  center: ':---:',
  right: '---:',
};

/** Sets every column's alignment at once (see the module doc comment on why not per-column). */
function setAllColumnsAlign(value: string, align: Align): string {
  const lines = tableLines(value);
  if (lines.length < 2) return value;
  const colCount = splitRow(lines[0]!).length;
  lines[1] = joinRow(new Array(colCount).fill(ALIGN_MARKER[align]));
  return lines.join('\n');
}

export function TableToolbar({
  anchor,
}: {
  anchor: string;
}): React.JSX.Element {
  const [, forceUpdate] = useReducer((n: number) => n + 1, 0);

  // `BlockTextEditor` focuses the table's overlay textarea from its own
  // layout effect, which runs *after* this component's own initial render in
  // the same commit -- nothing else would tell this component to re-render
  // once that focus happens, leaving `active` (and every button) stuck at
  // whatever it read on mount.
  useEffect(() => {
    function onFocusIn(): void {
      forceUpdate();
    }
    document.addEventListener('focusin', onFocusIn);
    return () => document.removeEventListener('focusin', onFocusIn);
  }, []);

  function run(fn: (value: string) => string): ReturnType<typeof activateOn> {
    return activateOn(() => {
      const textarea = activeTableTextarea();
      if (!textarea) return;
      textarea.value = fn(textarea.value);
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      forceUpdate();
    });
  }

  const active = activeTableTextarea() != null;

  return (
    <div
      role="toolbar"
      aria-label="Table formatting"
      data-anchor={anchor}
      style={{ display: 'flex', gap: '0.25rem', alignItems: 'center' }}
    >
      <button
        type="button"
        aria-label="Add row"
        disabled={!active}
        {...run(addRow)}
      >
        +Row
      </button>
      <button
        type="button"
        aria-label="Delete row"
        disabled={!active}
        {...run(deleteRow)}
      >
        -Row
      </button>
      <button
        type="button"
        aria-label="Add column"
        disabled={!active}
        {...run(addColumn)}
      >
        +Col
      </button>
      <button
        type="button"
        aria-label="Delete column"
        disabled={!active}
        {...run(deleteColumn)}
      >
        -Col
      </button>
      <button
        type="button"
        aria-label="Align all columns left"
        disabled={!active}
        {...run((v) => setAllColumnsAlign(v, 'left'))}
      >
        ⇤
      </button>
      <button
        type="button"
        aria-label="Align all columns center"
        disabled={!active}
        {...run((v) => setAllColumnsAlign(v, 'center'))}
      >
        ⇔
      </button>
      <button
        type="button"
        aria-label="Align all columns right"
        disabled={!active}
        {...run((v) => setAllColumnsAlign(v, 'right'))}
      >
        ⇥
      </button>
      {!active && <span>Double-click the table to edit rows/columns.</span>}
    </div>
  );
}
