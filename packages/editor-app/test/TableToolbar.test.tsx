/**
 * Phase 2 acceptance (plan: contextual-formatting-toolbar): the table
 * toolbar's row/column/alignment controls mutate the active table grid
 * (`BlockTextEditor`'s input-grid table editor, issue #259), and stay
 * disabled until that grid actually exists and has focus (i.e. until the
 * table is being edited, not just selected).
 */
import { BlockTextEditor, getActiveTableGrid } from '@emiljs/editor';
import { Deck } from '@emiljs/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { TableToolbar } from '../src/TableToolbar.js';

afterEach(cleanup);

const SRC = '# Title\n\n| a | b |\n| :--- | :--- |\n| 1 | 2 |\n';

function tableCellInputs(): HTMLInputElement[] {
  const inputs = Array.from(document.body.querySelectorAll('input'));
  if (inputs.length === 0) throw new Error('no table-edit inputs found');
  return inputs;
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
  test('every control is disabled when there is no active table-edit grid', () => {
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

  test('Add row appends a blank row to the grid', () => {
    render(<Harness />);
    expect(tableCellInputs().map((input) => input.value)).toEqual([
      'a',
      'b',
      '1',
      '2',
    ]);

    const button = screen.getByRole('button', { name: 'Add row' });
    fireEvent.mouseDown(button);
    fireEvent.click(button);

    expect(tableCellInputs().map((input) => input.value)).toEqual([
      'a',
      'b',
      '1',
      '2',
      '',
      '',
    ]);
  });

  test('Delete row removes the last row but never the header row', () => {
    render(<Harness />);
    const button = screen.getByRole('button', { name: 'Delete row' });

    fireEvent.mouseDown(button);
    fireEvent.click(button);
    expect(tableCellInputs().map((input) => input.value)).toEqual(['a', 'b']);

    // Nothing left to delete without losing the header row.
    fireEvent.mouseDown(button);
    fireEvent.click(button);
    expect(tableCellInputs().map((input) => input.value)).toEqual(['a', 'b']);
  });

  test('Add column appends a blank column to every row', () => {
    render(<Harness />);
    const button = screen.getByRole('button', { name: 'Add column' });

    fireEvent.mouseDown(button);
    fireEvent.click(button);

    expect(tableCellInputs().map((input) => input.value)).toEqual([
      'a',
      'b',
      '',
      '1',
      '2',
      '',
    ]);
  });

  test('Delete column removes the last column but never the last remaining one', () => {
    render(<Harness />);
    const button = screen.getByRole('button', { name: 'Delete column' });

    fireEvent.mouseDown(button);
    fireEvent.click(button);
    expect(tableCellInputs().map((input) => input.value)).toEqual(['a', '1']);

    fireEvent.mouseDown(button);
    fireEvent.click(button);
    expect(tableCellInputs().map((input) => input.value)).toEqual(['a', '1']);
  });

  test('Align all columns center rewrites the alignment row for every column', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <BlockTextEditor index={0} anchor="b1" />
        <TableToolbar anchor="b1" />
      </Deck>,
    );
    const button = screen.getByRole('button', {
      name: 'Align all columns center',
    });

    fireEvent.mouseDown(button);
    fireEvent.click(button);
    fireEvent.blur(tableCellInputs()[0]!);

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0].source).toBe(
      '# Title\n\n| a | b |\n| :---: | :---: |\n| 1 | 2 |',
    );
  });

  test('clicking a button keeps focus inside the grid, not on the button', () => {
    render(<Harness />);
    const button = screen.getByRole('button', { name: 'Add row' });

    fireEvent.mouseDown(button);

    expect(getActiveTableGrid()).not.toBeNull();
  });
});
