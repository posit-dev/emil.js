/**
 * The top bar's three fixed sections: styling on the left, the contextual
 * toolbar in the middle (reserved, with a hint while empty), and history,
 * actions, view buttons and the add menus on the right.
 */
import { createPortal } from 'react-dom';
import { useState } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { MenuBar } from '../src/MenuBar.js';
import { BarItem } from '../src/overflow/bar.js';

afterEach(cleanup);

function Harness({ withContext }: { withContext: boolean }): React.JSX.Element {
  const [leftEl, setLeftEl] = useState<HTMLDivElement | null>(null);
  const [contextEl, setContextEl] = useState<HTMLDivElement | null>(null);
  const [rightEl, setRightEl] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <MenuBar
        leftRef={setLeftEl}
        contextRef={setContextEl}
        rightRef={setRightEl}
      />
      {leftEl && (
        <BarItem id="style" order={0} keep={1} target={leftEl}>
          <button type="button">style</button>
        </BarItem>
      )}
      {contextEl &&
        withContext &&
        createPortal(<button type="button">bold</button>, contextEl)}
      {rightEl && (
        <>
          <BarItem id="add" order={60} keep={60} target={rightEl}>
            <button type="button">add</button>
          </BarItem>
          <BarItem id="undo" order={10} keep={100} target={rightEl}>
            <button type="button">undo</button>
          </BarItem>
        </>
      )}
    </>
  );
}

function section(selector: string): HTMLElement {
  return screen
    .getByRole('group', { name: 'Editor toolbar' })
    .querySelector<HTMLElement>(selector)!;
}

describe('MenuBar', () => {
  test('renders left, context and right sections in order', () => {
    render(<Harness withContext />);

    const bar = screen.getByRole('group', { name: 'Editor toolbar' });
    expect(
      Array.from(bar.children).map((el) =>
        ['left', 'context', 'right'].find((name) =>
          el.classList.contains(`ed-menubar-${name}`),
        ),
      ),
    ).toEqual(['left', 'context', 'right']);
  });

  test('sections are named groups', () => {
    render(<Harness withContext />);
    expect(screen.getByRole('group', { name: 'Style' })).not.toBeNull();
    expect(screen.getByRole('group', { name: 'Actions' })).not.toBeNull();
  });

  test('items land in their own sections', () => {
    render(<Harness withContext />);

    expect(section('.ed-menubar-left .ed-ovf-row').textContent).toBe('style');
    expect(section('.ed-menubar-context').textContent).toBe('bold');
    expect(section('.ed-menubar-right .ed-ovf-row').textContent).toContain(
      'undo',
    );
    expect(section('.ed-menubar-right .ed-ovf-row').textContent).toContain(
      'add',
    );
  });

  test('items are placed by their order, not by when they mounted', () => {
    render(<Harness withContext />);
    const orders = Array.from(
      section('.ed-menubar-right .ed-ovf-row').querySelectorAll<HTMLElement>(
        '.ed-bar-item',
      ),
    )
      .sort((a, b) => Number(a.style.order) - Number(b.style.order))
      .map((el) => el.textContent);
    // `add` mounted first but is ordered after `undo`.
    expect(orders).toEqual(['undo', 'add']);
  });

  test('the middle section is empty (so the hint shows) when no toolbar is portaled in', () => {
    render(<Harness withContext={false} />);

    const context = section('.ed-menubar-context');
    expect(context.childNodes.length).toBe(0);
    expect(context.getAttribute('data-hint')).toBe(
      'Select an element to format it',
    );
  });
});
