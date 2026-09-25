/**
 * Phase 2 acceptance (plan: contextual-formatting-toolbar): the table
 * toolbar's row/column/alignment controls mutate the overlaid textarea's raw
 * Markdown (see `BlockTextEditor`'s table-editing path), and stay disabled
 * until that textarea actually exists (i.e. until the table is being
 * edited, not just selected).
 */
import { BlockTextEditor } from '@emiljs/editor';
import { Deck } from '@emiljs/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { TableToolbar } from '../src/TableToolbar.js';

afterEach(cleanup);

const SRC = '# Title\n\n| a | b |\n| :--- | :--- |\n| 1 | 2 |\n';

function tableTextarea(): HTMLTextAreaElement {
  const textarea = document.body.querySelector('textarea');
  if (!textarea) throw new Error('no table-edit textarea found');
  return textarea;
}

function Harness(): React.JSX.Element {
  return (
    <Deck source={SRC}>
      <BlockTextEditor index={0} anchor="b1" />
      <TableToolbar anchor="b1" />
    </Deck>
  );
}

describe('TableToolbar', () => {
  test('every control is disabled when there is no active table-edit textarea', () => {
    render(
      <Deck source={SRC}>
        <TableToolbar anchor="b1" />
      </Deck>,
    );
    for (const name of [
      'Add row',
      'Delete row',
      'Add column',
      'Delete column',
      'Align all columns left',
      'Align all columns center',
      'Align all columns right',
    ]) {
      expect(
        screen.getByRole<HTMLButtonElement>('button', { name }).disabled,
      ).toBe(true);
    }
    expect(
      screen.getByText('Double-click the table to edit rows/columns.'),
    ).not.toBeNull();
  });

  test('Add row appends a blank row to the textarea', () => {
    render(<Harness />);
    const textarea = tableTextarea();
    expect(textarea.value).toBe('| a | b |\n| :--- | :--- |\n| 1 | 2 |');

    const button = screen.getByRole('button', { name: 'Add row' });
    fireEvent.mouseDown(button);
    fireEvent.click(button);

    expect(textarea.value).toBe(
      '| a | b |\n| :--- | :--- |\n| 1 | 2 |\n|  |  |',
    );
  });

  test('Delete row removes the last row but never the header/alignment rows', () => {
    render(<Harness />);
    const textarea = tableTextarea();
    const button = screen.getByRole('button', { name: 'Delete row' });

    fireEvent.mouseDown(button);
    fireEvent.click(button);
    expect(textarea.value).toBe('| a | b |\n| :--- | :--- |');

    // Nothing left to delete without losing the header/alignment rows.
    fireEvent.mouseDown(button);
    fireEvent.click(button);
    expect(textarea.value).toBe('| a | b |\n| :--- | :--- |');
  });

  test('Add column appends a blank column to every row', () => {
    render(<Harness />);
    const textarea = tableTextarea();
    const button = screen.getByRole('button', { name: 'Add column' });

    fireEvent.mouseDown(button);
    fireEvent.click(button);

    expect(textarea.value).toBe(
      '| a | b |  |\n| :--- | :--- | :--- |\n| 1 | 2 |  |',
    );
  });

  test('Delete column removes the last column but never the last remaining one', () => {
    render(<Harness />);
    const textarea = tableTextarea();
    const button = screen.getByRole('button', { name: 'Delete column' });

    fireEvent.mouseDown(button);
    fireEvent.click(button);
    expect(textarea.value).toBe('| a |\n| :--- |\n| 1 |');

    fireEvent.mouseDown(button);
    fireEvent.click(button);
    expect(textarea.value).toBe('| a |\n| :--- |\n| 1 |');
  });

  test('Align all columns center rewrites the alignment row for every column', () => {
    render(<Harness />);
    const textarea = tableTextarea();
    const button = screen.getByRole('button', {
      name: 'Align all columns center',
    });

    fireEvent.mouseDown(button);
    fireEvent.click(button);

    expect(textarea.value).toBe('| a | b |\n| :---: | :---: |\n| 1 | 2 |');
  });

  test('clicking a button keeps focus on the textarea, not the button', () => {
    render(<Harness />);
    const textarea = tableTextarea();
    expect(document.activeElement).toBe(textarea);

    const button = screen.getByRole('button', { name: 'Add row' });
    fireEvent.mouseDown(button);
    expect(document.activeElement).toBe(textarea);
  });
});
