import { afterEach, describe, expect, test } from 'vitest';
import { enhance } from '../src/deck.js';
import { cleanup, makeDeck, press } from './support.js';

afterEach(cleanup);

const TABSET = `<div class="panel-tabset">
<div class="emiljs-tabpanel"><h2>One</h2><p>First.</p></div>
<div class="emiljs-tabpanel"><h2>Two</h2><p>Second.</p></div>
<div class="emiljs-tabpanel"><h2>Three</h2><p>Third.</p></div>
</div>`;

function deckWithTabs(): HTMLElement {
  const root = makeDeck({ count: 2 });
  root.querySelector('section')!.insertAdjacentHTML('beforeend', TABSET);
  return root;
}

const tabsOf = (root: HTMLElement) => [
  ...root.querySelectorAll<HTMLElement>('[role="tab"]'),
];
const panelsOf = (root: HTMLElement) => [
  ...root.querySelectorAll<HTMLElement>('.emiljs-tabpanel'),
];

describe('tabsets (SPEC A40)', () => {
  test('builds a tablist from the headings and shows the first panel', () => {
    const root = deckWithTabs();
    enhance(root);
    const tabs = tabsOf(root);
    expect(tabs.map((t) => t.textContent)).toEqual(['One', 'Two', 'Three']);
    expect(root.querySelector('[role="tablist"]')).not.toBeNull();
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual([
      'true',
      'false',
      'false',
    ]);
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1, -1]);
    expect(panelsOf(root).map((p) => p.hidden)).toEqual([false, true, true]);
    tabs.forEach((tab, i) => {
      const panel = panelsOf(root)[i]!;
      expect(panel.getAttribute('role')).toBe('tabpanel');
      expect(panel.getAttribute('aria-labelledby')).toBe(tab.id);
      expect(tab.getAttribute('aria-controls')).toBe(panel.id);
    });
  });

  test('clicking a tab selects its panel', () => {
    const root = deckWithTabs();
    enhance(root);
    tabsOf(root)[2]!.click();
    expect(panelsOf(root).map((p) => p.hidden)).toEqual([true, true, false]);
    expect(tabsOf(root)[2]!.getAttribute('aria-selected')).toBe('true');
  });

  test('arrow keys, Home and End move between tabs and not between slides', () => {
    const root = deckWithTabs();
    const deck = enhance(root);
    const tabs = tabsOf(root);
    tabs[0]!.focus();
    press(tabs[0]!, 'ArrowRight');
    expect(document.activeElement).toBe(tabs[1]);
    expect(panelsOf(root).map((p) => p.hidden)).toEqual([true, false, true]);
    press(tabs[1]!, 'ArrowLeft');
    press(tabs[0]!, 'ArrowLeft');
    expect(document.activeElement).toBe(tabs[2]);
    press(tabs[2]!, 'Home');
    expect(document.activeElement).toBe(tabs[0]);
    press(tabs[0]!, 'End');
    expect(document.activeElement).toBe(tabs[2]);
    // Space on a tab is the button's own activation, not a deck step.
    press(tabs[2]!, ' ');
    expect(deck.index).toBe(0);
  });

  test('destroy restores the static DOM', () => {
    const root = deckWithTabs();
    const before = root.innerHTML;
    const deck = enhance(root);
    expect(root.innerHTML).not.toBe(before);
    deck.destroy();
    expect(root.innerHTML).toBe(before);
  });
});
