/**
 * Issue #248 acceptance: the children of a `.columns`/`.rows` wrapper are
 * listed as their own selectable rows in the element list, selecting one
 * reports `(anchor, child index)`, and the contextual toolbar's attribute
 * field edits only that child's opening fence line.
 */
import { useState } from 'react';
import type { Deck as DeckModel } from '@emiljs/core';
import { Deck } from '@emiljs/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ContextualToolbar } from '../src/ContextualToolbar.js';
import { ElementList } from '../src/ElementList.js';

afterEach(cleanup);

const SRC =
  ':::: {.columns}\n::: {.column}\nLeft\n:::\n\n::: {.column width=60}\nRight\n:::\n::::\n';

describe('ElementList child rows', () => {
  test('lists each column under its wrapper and reports the selection', () => {
    const onSelectChange = vi.fn();
    const onSelectedChildChange = vi.fn();
    function Harness(): React.JSX.Element {
      const [sidebarEl, setSidebarEl] = useState<HTMLDivElement | null>(null);
      return (
        <>
          <div ref={setSidebarEl} />
          <Deck source={SRC}>
            <ElementList
              sidebarEl={sidebarEl}
              selected="b0"
              onSelectChange={onSelectChange}
              selectedChild={1}
              onSelectedChildChange={onSelectedChildChange}
            />
          </Deck>
        </>
      );
    }
    render(<Harness />);

    const second = screen.getByRole('button', { name: 'Column 2' });
    expect(second.getAttribute('aria-current')).toBe('true');
    expect(
      screen
        .getByRole('button', { name: 'Column 1' })
        .getAttribute('aria-current'),
    ).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Column 1' }));
    expect(onSelectChange).toHaveBeenCalledWith('b0');
    expect(onSelectedChildChange).toHaveBeenCalledWith(0);
  });
});

describe('ChildPropertyEditor via ContextualToolbar', () => {
  test('editing a column attribute block rewrites only that fence line', () => {
    let latest: DeckModel | null = null;
    function Harness(): React.JSX.Element {
      const [contextEl, setContextEl] = useState<HTMLDivElement | null>(null);
      return (
        <>
          <div ref={setContextEl} />
          <Deck
            source={SRC}
            onChange={(d) => {
              latest = d;
            }}
          >
            <ContextualToolbar
              contextEl={contextEl}
              selected="b0"
              selectedChild={1}
              editing={false}
              cropping={false}
              onCroppingChange={() => {}}
            />
          </Deck>
        </>
      );
    }
    render(<Harness />);

    const input = screen.getByLabelText(/Column attributes/);
    expect((input as HTMLInputElement).value).toBe('.column width=60');
    fireEvent.change(input, { target: { value: '.column width=40 .accent' } });
    fireEvent.blur(input);

    expect(latest!.slides[0]!.source).toContain(
      '::: {.column width=40 .accent}\nRight',
    );
    expect(latest!.slides[0]!.source).toContain('::: {.column}\nLeft');
  });
});
