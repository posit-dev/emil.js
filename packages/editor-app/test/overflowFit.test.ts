import { describe, expect, test } from 'vitest';
import { computeOverflow, type FitItem } from '../src/overflow/fit.js';

const GAP = 8;
const MORE = 28;

/** Items of the given widths, each more important than the one after it. */
function items(...widths: number[]): FitItem[] {
  return widths.map((width, i) => ({ width, keep: widths.length - i }));
}

describe('computeOverflow', () => {
  test('nothing overflows when everything fits', () => {
    // 100 + 8 + 100 + 8 + 100 = 316
    expect(computeOverflow(items(100, 100, 100), 316, GAP, MORE)).toEqual([
      false,
      false,
      false,
    ]);
  });

  test('an empty section has nothing to overflow', () => {
    expect(computeOverflow([], 0, GAP, MORE)).toEqual([]);
  });

  test('the least important items overflow first, and the more button gets room', () => {
    // One short of fitting: the button needs 28 + 8, so only two fit
    // (100 + 8 + 100 = 208 <= 315 - 36 = 279, a third would be 316).
    expect(computeOverflow(items(100, 100, 100), 315, GAP, MORE)).toEqual([
      false,
      false,
      true,
    ]);
  });

  test('everything overflows when not even the first item fits beside the button', () => {
    expect(computeOverflow(items(100, 100), 50, GAP, MORE)).toEqual([
      true,
      true,
    ]);
  });

  test('priority, not position, decides what stays', () => {
    const list: FitItem[] = [
      { width: 100, keep: 1 },
      { width: 100, keep: 3 },
      { width: 100, keep: 2 },
    ];
    // Room for two beside the button: the two highest priorities stay.
    expect(computeOverflow(list, 290, GAP, MORE)).toEqual([true, false, false]);
  });

  test('ties keep the earlier item', () => {
    const list: FitItem[] = [
      { width: 100, keep: 1 },
      { width: 100, keep: 1 },
      { width: 100, keep: 1 },
    ];
    expect(computeOverflow(list, 290, GAP, MORE)).toEqual([false, false, true]);
  });

  test('stops at the first item that does not fit instead of skipping to a smaller one', () => {
    // Budget is 200 - 36 = 164. The second item (150) does not fit after the
    // first (60 + 8 + 150 = 218), and the narrow third one (20) would, but it
    // is less important than the second, so it overflows with it.
    const list: FitItem[] = [
      { width: 60, keep: 3 },
      { width: 150, keep: 2 },
      { width: 20, keep: 1 },
    ];
    expect(computeOverflow(list, 200, GAP, MORE)).toEqual([false, true, true]);
  });

  test('a lone item wider than the section overflows', () => {
    expect(computeOverflow(items(500), 300, GAP, MORE)).toEqual([true]);
  });

  test('a lone item that fits is not hidden', () => {
    expect(computeOverflow(items(250), 300, GAP, MORE)).toEqual([false]);
  });
});

describe('computeOverflow over several rows', () => {
  test('items that overflow one row wrap onto a second before anything is hidden', () => {
    // Three 100px items need 316px on one row, but fit as 2 + 1 on two rows of 250.
    expect(computeOverflow(items(100, 100, 100), 250, GAP, MORE, 1)).toEqual([
      false,
      false,
      true,
    ]);
    expect(computeOverflow(items(100, 100, 100), 250, GAP, MORE, 2)).toEqual([
      false,
      false,
      false,
    ]);
  });

  test('the second row is used in on-screen order, not by priority', () => {
    // Rows of 150: everything cannot fit in two rows, and the button's 36px
    // leaves 114, one 100px item per row. Priority picks the two survivors.
    const list: FitItem[] = [
      { width: 100, keep: 1 },
      { width: 100, keep: 3 },
      { width: 100, keep: 2 },
    ];
    expect(computeOverflow(list, 150, GAP, MORE, 2)).toEqual([
      true,
      false,
      false,
    ]);
  });

  test('the menu button takes its room off every row', () => {
    // Four 100px items fit as 2 + 2 in rows of 230 (208 each), so no button.
    // In rows of 200 they do not (one per row), the button's 36px leaves 164,
    // still one per row, so the two highest-priority items stay.
    expect(
      computeOverflow(items(100, 100, 100, 100), 230, GAP, MORE, 2),
    ).toEqual([false, false, false, false]);
    expect(
      computeOverflow(items(100, 100, 100, 100), 200, GAP, MORE, 2),
    ).toEqual([false, false, true, true]);
  });

  test('an item wider than a whole row still overflows however many rows there are', () => {
    expect(computeOverflow(items(500), 300, GAP, MORE, 2)).toEqual([true]);
  });

  test('one row behaves exactly as before', () => {
    expect(computeOverflow(items(100, 100, 100), 315, GAP, MORE, 1)).toEqual(
      computeOverflow(items(100, 100, 100), 315, GAP, MORE),
    );
  });
});
