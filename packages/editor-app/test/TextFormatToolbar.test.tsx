/**
 * Phase 2 acceptance (plan: contextual-formatting-toolbar): the parts of the
 * text-formatting toolbar that don't depend on `document.execCommand`
 * actually being implemented (alignment is plain DOM style manipulation;
 * inline code is manual `Range` wrapping) are exercised for real here.
 * `execCommand`-backed commands (Bold/Italic/Strikethrough/Link) are wrapped
 * in a try/catch (see `runCommand`) precisely because environments like
 * happy-dom don't implement them -- clicking those buttons is only checked
 * here for "doesn't throw"; their actual formatting behavior needs a real
 * browser (Playwright).
 */
import { BlockTextEditor } from '@emiljs/editor';
import { Deck } from '@emiljs/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { TextFormatToolbar } from '../src/TextFormatToolbar.js';

afterEach(cleanup);

beforeEach(() => {
  window.getSelection()?.removeAllRanges();
});

const SRC = '# One\n\ntext one\n\n- a\n- b\n';

function blockEl(anchor: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(
    `[data-emiljs-anchor="${anchor}"]`,
  );
  if (!el) throw new Error(`no element for anchor ${anchor}`);
  return el;
}

function Harness({ anchor }: { anchor: string }): React.JSX.Element {
  return (
    <Deck source={SRC}>
      <BlockTextEditor index={0} anchor={anchor} />
      <TextFormatToolbar anchor={anchor} />
    </Deck>
  );
}

describe('TextFormatToolbar', () => {
  test('renders every documented control', () => {
    render(<Harness anchor="b0" />);
    for (const name of [
      'Bold',
      'Italic',
      'Strikethrough',
      'Underline',
      'Clear text styling',
      'Inline code',
      'Link',
      'Align left',
      'Align center',
      'Align right',
      'Outdent list item',
      'Indent list item',
    ]) {
      expect(screen.getByRole('button', { name })).not.toBeNull();
    }
    expect(
      screen.getByRole('spinbutton', { name: 'Font size' }),
    ).not.toBeNull();
    for (const label of ['Text color', 'Highlight color']) {
      expect(screen.getByLabelText(label)).not.toBeNull();
    }
  });

  test('the Block type dropdown shows the block, is off for a list, and commits the change and keeps editing the block (#215)', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <BlockTextEditor index={0} anchor="b0" />
        <TextFormatToolbar anchor="b0" />
      </Deck>,
    );
    const select = screen.getByRole<HTMLSelectElement>('combobox', {
      name: 'Block type',
    });
    expect(select.value).toBe('h1');
    fireEvent.change(select, { target: { value: 'blockquote' } });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]![0].slides[0].source).toContain('> One');
    // Still editing, on the rewritten block, with the toolbar still mounted.
    expect(blockEl('b0').tagName).toBe('BLOCKQUOTE');
    expect(blockEl('b0').isContentEditable).toBe(true);
    expect(screen.getByRole('toolbar')).not.toBeNull();

    cleanup();
    render(<Harness anchor="b2" />);
    expect(
      screen.getByRole<HTMLSelectElement>('combobox', { name: 'Block type' })
        .disabled,
    ).toBe(true);
  });

  test('clicking a button keeps focus on the editable block, not the button (mousedown is prevented)', () => {
    render(<Harness anchor="b0" />);
    const el = blockEl('b0');
    expect(document.activeElement).toBe(el);

    const bold = screen.getByRole('button', { name: 'Bold' });
    fireEvent.mouseDown(bold);
    expect(document.activeElement).toBe(el); // Still the block, not the button.
  });

  test('Align center sets text-align directly on the editable heading and toggles off on a second click', () => {
    render(<Harness anchor="b0" />);
    const el = blockEl('b0');
    const button = screen.getByRole('button', { name: 'Align center' });

    fireEvent.mouseDown(button);
    fireEvent.click(button);
    expect(el.style.textAlign).toBe('center');
    expect(button.getAttribute('aria-pressed')).toBe('true');

    fireEvent.mouseDown(button);
    fireEvent.click(button);
    expect(el.style.textAlign).toBe('');
    expect(button.getAttribute('aria-pressed')).toBe('false');
  });

  function setFontSize(value: string, key = 'Enter'): void {
    const input = screen.getByRole<HTMLInputElement>('spinbutton', {
      name: 'Font size',
    });
    fireEvent.change(input, { target: { value } });
    fireEvent.keyDown(input, { key });
  }

  test('the font size box shows the block size in em (1 when unset) and applies a typed value on Enter', () => {
    render(<Harness anchor="b1" />);
    const el = blockEl('b1');
    const input = screen.getByRole<HTMLInputElement>('spinbutton', {
      name: 'Font size',
    });
    expect(input.value).toBe('1');

    setFontSize('1.4');
    expect(el.style.fontSize).toBe('1.4em');
    expect(input.value).toBe('1.4');
  });

  test('the font size box clamps to its range and 1 clears the size', () => {
    render(<Harness anchor="b1" />);
    const el = blockEl('b1');

    setFontSize('50');
    expect(el.style.fontSize).toBe('9em');
    setFontSize('0.1');
    expect(el.style.fontSize).toBe('0.5em');
    setFontSize('1');
    expect(el.style.fontSize).toBe('');
  });

  test('Escape discards a typed value, and an empty value changes nothing', () => {
    render(<Harness anchor="b1" />);
    const el = blockEl('b1');

    setFontSize('2', 'Escape');
    expect(el.style.fontSize).toBe('');
    setFontSize('');
    expect(el.style.fontSize).toBe('');
  });

  test('the font size box is disabled for a list', () => {
    render(<Harness anchor="b2" />);
    expect(
      screen.getByRole<HTMLInputElement>('spinbutton', { name: 'Font size' })
        .disabled,
    ).toBe(true);
  });

  test('alignment buttons are disabled for a list (not in the alignable-tag allow-list)', () => {
    render(<Harness anchor="b2" />);
    const button = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Align center',
    });
    expect(button.disabled).toBe(true);
  });

  test('indent/outdent are enabled for a list and disabled for a heading', () => {
    render(<Harness anchor="b0" />);
    expect(
      screen.getByRole<HTMLButtonElement>('button', {
        name: 'Indent list item',
      }).disabled,
    ).toBe(true);

    cleanup();
    render(<Harness anchor="b2" />);
    expect(
      screen.getByRole<HTMLButtonElement>('button', {
        name: 'Indent list item',
      }).disabled,
    ).toBe(false);
  });

  test('Inline code wraps a non-collapsed selection in a <code> element', () => {
    render(<Harness anchor="b0" />);
    const el = blockEl('b0');
    const textNode = el.firstChild!;

    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 3); // "One"
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    const button = screen.getByRole('button', { name: 'Inline code' });
    fireEvent.mouseDown(button);
    fireEvent.click(button);

    expect(el.querySelector('code')?.textContent).toBe('One');
  });

  function select(textNode: Node, start: number, end: number): void {
    const range = document.createRange();
    range.setStart(textNode, start);
    range.setEnd(textNode, end);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
  }

  test('Underline wraps the selection in a styled span, and a second click unwraps it', () => {
    render(<Harness anchor="b0" />);
    const el = blockEl('b0');
    select(el.firstChild!, 0, 3); // "One"

    const button = screen.getByRole('button', { name: 'Underline' });
    fireEvent.mouseDown(button);
    const span = el.querySelector('span')!;
    expect(span.textContent).toBe('One');
    expect(span.style.getPropertyValue('text-decoration')).toContain(
      'underline',
    );
    expect(button.getAttribute('aria-pressed')).toBe('true');

    fireEvent.mouseDown(button);
    expect(el.querySelector('span')).toBeNull();
    expect(el.textContent).toBe('One');
  });

  test('Text and highlight color apply to the range saved when the box was pressed', () => {
    render(<Harness anchor="b0" />);
    const el = blockEl('b0');
    select(el.firstChild!, 0, 3);

    const color = screen.getByRole('button', { name: 'Text color' });
    fireEvent.mouseDown(color);
    // The box took focus, and the document selection with it.
    window.getSelection()!.removeAllRanges();
    fireEvent.click(color);
    const hex = screen.getByLabelText('Text color hex');
    fireEvent.change(hex, { target: { value: '#112233' } });

    const span = el.querySelector('span')!;
    expect(span.textContent).toBe('One');
    // A browser normalizes the hex to `rgb(...)`, happy-dom keeps it as typed.
    expect(span.style.color).toMatch(/^(#112233|rgb\(17, 34, 51\))$/);

    // A second pick edits the same span instead of nesting another.
    fireEvent.change(hex, { target: { value: '#445566' } });
    expect(el.querySelectorAll('span')).toHaveLength(1);
    expect(el.querySelector('span')!.style.color).toMatch(
      /^(#445566|rgb\(68, 85, 102\))$/,
    );
  });

  test('Clear text styling removes the span', () => {
    render(<Harness anchor="b0" />);
    const el = blockEl('b0');
    select(el.firstChild!, 0, 3);
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Underline' }));
    expect(el.querySelector('span')).not.toBeNull();

    fireEvent.mouseDown(
      screen.getByRole('button', { name: 'Clear text styling' }),
    );
    expect(el.querySelector('span')).toBeNull();
  });

  test('clicking execCommand-backed buttons does not throw even where execCommand is unimplemented', () => {
    // happy-dom has no `window.prompt` at all (not even a stub), unlike a
    // real browser -- stand one in so `toggleLink`'s `window.prompt` call
    // doesn't throw `TypeError: window.prompt is not a function`.
    window.prompt = vi.fn().mockReturnValue(null);
    render(<Harness anchor="b0" />);
    for (const name of ['Bold', 'Italic', 'Strikethrough', 'Link']) {
      const button = screen.getByRole('button', { name });
      expect(() => {
        fireEvent.mouseDown(button);
        fireEvent.click(button);
      }).not.toThrow();
    }
  });
});
