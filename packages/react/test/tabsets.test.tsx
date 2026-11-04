/**
 * Tabsets (SPEC A40) on the React deck: in deck mode the static stacked panels
 * get the same clickable ARIA tablist the vanilla runtime builds; the scroll
 * artifact stays static.
 */
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { Deck } from '../src/index.js';

afterEach(cleanup);

const SRC = `# Tabs

::: {.panel-tabset}
### One
First.

### Two
Second.
:::
`;

describe('React tabsets', () => {
  test('deck mode builds a tablist and switches panels on click', () => {
    render(<Deck source={SRC} mode="deck" />);
    const tabs = document.querySelectorAll<HTMLElement>('[role="tab"]');
    expect(tabs).toHaveLength(2);
    const panels = document.querySelectorAll<HTMLElement>('.emiljs-tabpanel');
    expect(panels[0]!.hidden).toBe(false);
    expect(panels[1]!.hidden).toBe(true);
    act(() => {
      fireEvent.click(tabs[1]!);
    });
    expect(panels[0]!.hidden).toBe(true);
    expect(panels[1]!.hidden).toBe(false);
    expect(tabs[1]!.getAttribute('aria-selected')).toBe('true');
  });

  test('scroll mode stays the static artifact: no tab bar, every panel shown', () => {
    render(<Deck source={SRC} mode="scroll" />);
    expect(document.querySelector('[role="tablist"]')).toBeNull();
    const panels = document.querySelectorAll<HTMLElement>('.emiljs-tabpanel');
    expect(panels).toHaveLength(2);
    for (const panel of panels) expect(panel.hidden).toBe(false);
  });
});
