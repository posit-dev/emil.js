/**
 * Tabsets (SPEC A40) on the React deck: the static stacked panels get the same
 * clickable ARIA tablist the vanilla runtime builds.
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
  test('builds a tablist and switches panels on click', () => {
    render(<Deck source={SRC} />);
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
});
