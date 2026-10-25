/**
 * Issue #249 acceptance: a selected `.column`/`.row` gets a splitter on the
 * edge it shares with its neighbour; moving it rewrites both children's
 * `width` ratios (and nothing else) in one edit. happy-dom has no layout, so
 * `getBoundingClientRect` is stubbed to a 1000px wrapper split 490/20/490.
 */
import type { Deck as DeckModel } from '@emiljs/core';
import { Deck } from '@emiljs/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ChildSplitter, clampSplitDelta } from '../src/ChildSplitter.js';

afterEach(cleanup);

const SRC =
  ':::: {.columns}\n::: {.column}\nLeft\n:::\n\n::: {.column}\nRight\n:::\n::::\n';

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      const kids = Array.from(
        this.parentElement?.querySelectorAll(':scope > .column') ?? [],
      );
      const at = kids.indexOf(this);
      const [left, width] =
        at === 0 ? [0, 490] : at === 1 ? [510, 490] : [0, 1000];
      return {
        left,
        top: 0,
        width,
        height: 100,
        right: left + width,
        bottom: 100,
        x: left,
        y: 0,
        toJSON: () => ({}),
      } as DOMRect;
    },
  );
});

function setup(child: number): () => DeckModel | null {
  let latest: DeckModel | null = null;
  render(
    <Deck
      source={SRC}
      onChange={(d) => {
        latest = d;
      }}
    >
      <ChildSplitter anchor="b0" child={child} />
    </Deck>,
  );
  return () => latest;
}

describe('ChildSplitter', () => {
  test('arrow keys move the shared edge and rewrite both widths', () => {
    const latest = setup(0);
    const sep = screen.getByRole('separator', {
      name: 'Resize column 1 and 2',
    });
    expect(sep.getAttribute('aria-orientation')).toBe('vertical');
    fireEvent.keyDown(sep, { key: 'ArrowRight' });
    expect(latest()!.slides[0]!.source).toBe(
      ':::: {.columns}\n::: {.column width=50}\nLeft\n:::\n\n::: {.column width=48}\nRight\n:::\n::::',
    );
  });

  test('the last column splits against its predecessor', () => {
    setup(1);
    expect(
      screen.getByRole('separator', { name: 'Resize column 1 and 2' }),
    ).toBeTruthy();
  });

  test('a lone child has no splitter', () => {
    render(
      <Deck source={':::: {.columns}\n::: {.column}\nOnly\n:::\n::::\n'}>
        <ChildSplitter anchor="b0" child={0} />
      </Deck>,
    );
    expect(screen.queryByRole('separator')).toBeNull();
  });
});

describe('clampSplitDelta', () => {
  test('keeps both neighbours at least 10% of the wrapper', () => {
    expect(clampSplitDelta(900, 490, 490, 1000)).toBe(390);
    expect(clampSplitDelta(-900, 490, 490, 1000)).toBe(-390);
    expect(clampSplitDelta(25, 490, 490, 1000)).toBe(25);
  });
});
