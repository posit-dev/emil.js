/**
 * Tabsets (SPEC A40). The static DOM is a `.panel-tabset` holding one
 * `.emiljs-tabpanel` per tab, each starting with its heading, so with no script
 * (or in print) every panel is readable. This enhancement gives each tabset an
 * ARIA tablist built from those headings, shows one panel at a time and adds the
 * arrow-key navigation, and `destroy` restores the static DOM exactly.
 */
const TABSET = '.panel-tabset';
const PANEL = 'emiljs-tabpanel';
const ENHANCED_ATTR = 'data-emiljs-tabs';

let counter = 0;

/** Enhance every tabset under `root`. Returns a function that undoes it. */
export function enhanceTabsets(root: HTMLElement): () => void {
  const undo: (() => void)[] = [];
  for (const tabset of root.querySelectorAll<HTMLElement>(TABSET)) {
    if (tabset.hasAttribute(ENHANCED_ATTR)) continue;
    const undoOne = enhanceTabset(tabset);
    if (undoOne) undo.push(undoOne);
  }
  return () => {
    for (const fn of undo.reverse()) fn();
  };
}

function enhanceTabset(tabset: HTMLElement): (() => void) | null {
  const doc = tabset.ownerDocument;
  const panels = [...tabset.children].filter((el): el is HTMLElement =>
    el.classList.contains(PANEL),
  );
  if (panels.length === 0) return null;

  const prefix = `emiljs-tabset-${++counter}`;
  const tablist = doc.createElement('div');
  tablist.className = 'emiljs-tablist';
  tablist.setAttribute('role', 'tablist');

  const restore: (() => void)[] = [];
  const setAttr = (el: HTMLElement, name: string, value: string) => {
    const before = el.getAttribute(name);
    el.setAttribute(name, value);
    restore.push(() => {
      if (before === null) el.removeAttribute(name);
      else el.setAttribute(name, before);
    });
  };

  const tabs = panels.map((panel, i) => {
    const tab = doc.createElement('button');
    tab.type = 'button';
    tab.id = `${prefix}-tab-${i + 1}`;
    tab.className = 'emiljs-tab';
    tab.setAttribute('role', 'tab');
    tab.textContent = panel.firstElementChild?.textContent?.trim() ?? '';
    if (!panel.id) setAttr(panel, 'id', `${prefix}-panel-${i + 1}`);
    tab.setAttribute('aria-controls', panel.id);
    setAttr(panel, 'role', 'tabpanel');
    setAttr(panel, 'aria-labelledby', tab.id);
    tablist.appendChild(tab);
    return tab;
  });

  const select = (index: number, focus = false): void => {
    panels.forEach((panel, i) => {
      panel.hidden = i !== index;
      const tab = tabs[i]!;
      tab.setAttribute('aria-selected', String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
    });
    if (focus) tabs[index]!.focus();
  };

  const wasHidden = panels.map((panel) => panel.hidden);
  tabset.insertBefore(tablist, panels[0]!);
  tabset.setAttribute(ENHANCED_ATTR, '');
  select(0);

  tabs.forEach((tab, i) => tab.addEventListener('click', () => select(i)));
  tablist.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const current = tabs.indexOf(doc.activeElement as HTMLButtonElement);
    if (current < 0) return;
    const rtl = doc.defaultView?.getComputedStyle(tablist).direction === 'rtl';
    let target: number;
    switch (e.key) {
      case 'ArrowRight':
        target = current + (rtl ? -1 : 1);
        break;
      case 'ArrowLeft':
        target = current + (rtl ? 1 : -1);
        break;
      case 'Home':
        target = 0;
        break;
      case 'End':
        target = tabs.length - 1;
        break;
      case ' ':
      case 'Enter':
        // A button's own activation; just keep the deck from also stepping.
        e.stopPropagation();
        return;
      default:
        return;
    }
    // The deck binds the same keys to slide navigation: a tab list owns them.
    e.preventDefault();
    e.stopPropagation();
    select((target + tabs.length) % tabs.length, true);
  });

  return () => {
    tablist.remove();
    tabset.removeAttribute(ENHANCED_ATTR);
    panels.forEach((panel, i) => {
      panel.hidden = wasHidden[i]!;
    });
    for (const fn of restore) fn();
  };
}
