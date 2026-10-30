/**
 * The top bar's three fixed sections: styling on the left, the contextual
 * toolbar in the middle (reserved, with a hint while empty), and history,
 * actions, children and the add menus on the right, in that order.
 */
import { createPortal } from 'react-dom';
import { useState } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { MenuBar } from '../src/MenuBar.js';

afterEach(cleanup);

function Harness({ withContext }: { withContext: boolean }): React.JSX.Element {
  const [leftEl, setLeftEl] = useState<HTMLDivElement | null>(null);
  const [contextEl, setContextEl] = useState<HTMLDivElement | null>(null);
  const [historyEl, setHistoryEl] = useState<HTMLDivElement | null>(null);
  const [actionsEl, setActionsEl] = useState<HTMLDivElement | null>(null);
  const [endEl, setEndEl] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <MenuBar
        leftRef={setLeftEl}
        contextRef={setContextEl}
        historyRef={setHistoryEl}
        actionsRef={setActionsEl}
        endRef={setEndEl}
      >
        <button type="button">child</button>
      </MenuBar>
      {leftEl && createPortal(<button type="button">style</button>, leftEl)}
      {contextEl &&
        withContext &&
        createPortal(<button type="button">bold</button>, contextEl)}
      {historyEl &&
        createPortal(<button type="button">undo</button>, historyEl)}
      {actionsEl &&
        createPortal(<button type="button">deselect</button>, actionsEl)}
      {endEl && createPortal(<button type="button">add</button>, endEl)}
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

  test('portals land in their own sections', () => {
    render(<Harness withContext />);

    expect(section('.ed-menubar-left').textContent).toBe('style');
    expect(section('.ed-menubar-context').textContent).toBe('bold');
    // History, actions, children, then the add menus.
    expect(section('.ed-menubar-right').textContent).toBe(
      'undodeselectchildadd',
    );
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
