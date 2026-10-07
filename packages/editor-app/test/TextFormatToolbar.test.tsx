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
      'Inline code',
      'Link',
      'Align left',
      'Align center',
      'Align right',
      'Decrease font size',
      'Increase font size',
      'Outdent list item',
      'Indent list item',
    ]) {
      expect(screen.getByRole('button', { name })).not.toBeNull();
    }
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

  test('font size buttons step the block along the scale and clamp at either end', () => {
    render(<Harness anchor="b0" />);
    const el = blockEl('b0');
    const press = (name: string): void => {
      const button = screen.getByRole('button', { name });
      fireEvent.mouseDown(button);
      fireEvent.click(button);
    };

    press('Increase font size');
    expect(el.style.fontSize).toBe('1.4em');
    press('Increase font size');
    expect(el.style.fontSize).toBe('2em');
    expect(
      screen.getByRole<HTMLButtonElement>('button', {
        name: 'Increase font size',
      }).disabled,
    ).toBe(true);

    press('Decrease font size');
    press('Decrease font size');
    expect(el.style.fontSize).toBe('');
    press('Decrease font size');
    expect(el.style.fontSize).toBe('0.8em');
    expect(
      screen.getByRole<HTMLButtonElement>('button', {
        name: 'Decrease font size',
      }).disabled,
    ).toBe(true);
  });

  test('font size buttons are disabled for a list', () => {
    render(<Harness anchor="b2" />);
    for (const name of ['Decrease font size', 'Increase font size']) {
      expect(
        screen.getByRole<HTMLButtonElement>('button', { name }).disabled,
      ).toBe(true);
    }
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
