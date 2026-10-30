/**
 * Bar sections whose items move into a "..." menu when they stop fitting.
 *
 * The problem: a section's items come from components that React owns (a
 * toolbar's own controls, or other components portaling into the bar), and
 * React throws if a node it manages is moved to another parent. So every item
 * lives in its own *wrapper element that this module creates and owns*, and
 * React only ever renders into that wrapper (a portal container, never a
 * child). Moving an item between the row and the overflow panel is then just
 * moving the wrapper: no remount, so focus-free state (an open picker's
 * position, a half-typed value) and effects survive, and no duplicated DOM.
 *
 * - `SectionController` owns one section's row, panel and wrappers, measures
 *   the inline ones, asks `computeOverflow` what fits, and moves wrappers.
 * - `BarItem` portals its children into a wrapper of a section's controller,
 *   found from the row element (the portal target other components already
 *   receive as a prop), so a plain `<div>` target still works as a plain portal.
 * - `OverflowBar` renders a controller's row, "..." button and panel, and
 *   wraps its own children as items (what the contextual toolbars use).
 */
import {
  Children,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { MoreIcon } from '../icons.js';
import { activateOn } from '../toolbarActivation.js';
import { computeOverflow } from './fit.js';

/** The "..." button's width in px (fixed in `editor.css`), which the fit leaves room for. */
const MORE_WIDTH = 28;

/**
 * How many rows each bar section wraps onto before it resorts to its "..."
 * menu. `--ed-menubar-height` in `editor.css` is sized for this many rows.
 */
export const BAR_ROWS = 2;

interface Entry {
  el: HTMLElement;
  order: number;
  keep: number;
  /** Last measured width while in the row; kept so an item in the panel still counts. */
  width: number;
  overflowed: boolean;
}

export class SectionController {
  private rootEl: HTMLElement | null = null;
  private rowEl: HTMLElement | null = null;
  private panelEl: HTMLElement | null = null;
  private entries = new Map<string, Entry>();
  private listeners = new Set<() => void>();
  private observer: ResizeObserver | null = null;
  private overflowCount = 0;
  private rows = 1;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** How many items are in the panel right now. */
  getOverflowCount = (): number => this.overflowCount;

  setRoot(el: HTMLElement | null): void {
    this.rootEl = el;
    this.observe();
  }

  setRow(el: HTMLElement | null): void {
    this.rowEl = el;
    if (el) controllers.set(el, this);
    this.place();
  }

  setPanel(el: HTMLElement | null): void {
    this.panelEl = el;
    this.place();
  }

  /** How many rows the items may wrap onto before the rest overflows. */
  setRows(rows: number): void {
    if (rows === this.rows) return;
    this.rows = rows;
    this.fit();
  }

  add(id: string, el: HTMLElement, order: number, keep: number): void {
    this.entries.set(id, { el, order, keep, width: 0, overflowed: false });
    this.place();
  }

  update(id: string, order: number, keep: number): void {
    const entry = this.entries.get(id);
    if (!entry || (entry.order === order && entry.keep === keep)) return;
    entry.order = order;
    entry.keep = keep;
    this.fit();
  }

  remove(id: string): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.observer?.unobserve(entry.el);
    // Detached, not destroyed: React still removes its own children from it.
    entry.el.remove();
    this.entries.delete(id);
    this.fit();
  }

  dispose(): void {
    this.observer?.disconnect();
    this.observer = null;
    if (this.rowEl) controllers.delete(this.rowEl);
  }

  /** Put every wrapper into the row (new ones start there, to be measured), then fit. */
  private place(): void {
    if (!this.rowEl || !this.panelEl) return;
    for (const entry of this.entries.values()) {
      const home = entry.overflowed ? this.panelEl : this.rowEl;
      if (entry.el.parentElement !== home) home.appendChild(entry.el);
      this.observer?.observe(entry.el);
    }
    this.fit();
  }

  private observe(): void {
    if (typeof ResizeObserver === 'undefined' || this.observer) return;
    this.observer = new ResizeObserver(() => this.fit());
    if (this.rootEl) this.observer.observe(this.rootEl);
    for (const entry of this.entries.values()) this.observer.observe(entry.el);
  }

  fit(): void {
    const { rootEl: root, rowEl: row, panelEl: panel } = this;
    if (!root || !row || !panel) return;
    const entries = [...this.entries.values()].sort(
      (a, b) => a.order - b.order,
    );
    for (const entry of entries) {
      if (!entry.overflowed) {
        entry.width = entry.el.getBoundingClientRect().width;
      }
    }

    const rootStyle = getComputedStyle(root);
    const available =
      root.getBoundingClientRect().width -
      (parseFloat(rootStyle.paddingLeft) || 0) -
      (parseFloat(rootStyle.paddingRight) || 0);
    const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
    const flags = computeOverflow(
      entries.map((entry) => ({ width: entry.width, keep: entry.keep })),
      available,
      gap,
      MORE_WIDTH,
      this.rows,
    );

    entries.forEach((entry, i) => {
      const order = String(entry.order);
      if (entry.el.style.order !== order) entry.el.style.order = order;
      // Never pull the control being typed into out from under the user.
      if (entry.el.contains(document.activeElement)) return;
      entry.overflowed = flags[i]!;
      const home = entry.overflowed ? panel : row;
      if (entry.el.parentElement !== home) home.appendChild(entry.el);
    });

    const count = entries.filter((entry) => entry.overflowed).length;
    if (count !== this.overflowCount) {
      this.overflowCount = count;
      for (const listener of this.listeners) listener();
    }
  }
}

/** Row element -> its section's controller, so a component holding only the portal target can join the section. */
const controllers = new WeakMap<HTMLElement, SectionController>();

/** The portal target `BarItem` joins when it is given none, for a subtree that cannot pass it down. */
export const BarTargetContext = createContext<HTMLElement | null>(null);

export function BarItem({
  id,
  order,
  keep,
  target,
  controller: given,
  children,
}: {
  id: string;
  /** Position within the section (CSS `order`), whichever of row or panel it is in. */
  order: number;
  /** Stays in the row longer the higher it is (see `computeOverflow`). */
  keep: number;
  /** The section's row element (the bar's portal target); defaults to `BarTargetContext`. */
  target?: HTMLElement | null;
  /** The section's controller directly, for a section's own children. */
  controller?: SectionController;
  children: ReactNode;
}): React.JSX.Element | null {
  const contextTarget = useContext(BarTargetContext);
  const rowEl = target ?? contextTarget;
  const controller = given ?? (rowEl ? controllers.get(rowEl) : undefined);
  const [wrapper, setWrapper] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    if (!controller) return;
    const el = document.createElement('div');
    el.className = 'ed-bar-item';
    el.dataset.barItem = id;
    controller.add(id, el, order, keep);
    setWrapper(el);
    return () => {
      controller.remove(id);
      setWrapper(null);
    };
    // `order` and `keep` are applied by the effect below, not by re-adding.
  }, [controller, id]);

  useLayoutEffect(() => {
    controller?.update(id, order, keep);
  }, [controller, id, order, keep]);

  // The wrapper is empty until React has rendered the portal into it (the
  // render after `setWrapper`), so the first measurement saw no width. Fit
  // again now that the content is there; later size changes come from the
  // section's ResizeObserver.
  useLayoutEffect(() => {
    if (wrapper) controller?.fit();
  }, [controller, wrapper]);

  // No section to join (a plain `<div>` target): an ordinary portal.
  if (!controller) return rowEl ? createPortal(children, rowEl) : null;
  return wrapper ? createPortal(children, wrapper) : null;
}

export interface OverflowBarProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  'children'
> {
  /** Each child becomes an item, kept in the row in order: the last overflows first. */
  children?: ReactNode;
  /** The edge the panel opens flush with. */
  align?: 'start' | 'end';
  /** How many rows the items wrap onto before the rest moves into the menu. Defaults to one. */
  rows?: number;
  /** Receives the row element: the portal target for `BarItem`s from other components. */
  rowRef?: (el: HTMLDivElement | null) => void;
  /** The "..." button's accessible name. */
  moreLabel?: string;
}

export function OverflowBar({
  children,
  align = 'start',
  rows = 1,
  rowRef,
  moreLabel = 'More',
  className,
  ...rest
}: OverflowBarProps): React.JSX.Element {
  const [controller] = useState(() => new SectionController());
  useLayoutEffect(() => controller.setRows(rows), [controller, rows]);
  const overflowCount = useSyncExternalStore(
    controller.subscribe,
    controller.getOverflowCount,
  );
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const moreRef = useRef<HTMLButtonElement | null>(null);
  const panelId = useId();
  const isOpen = open && overflowCount > 0;

  const setRoot = useCallback(
    (el: HTMLDivElement | null) => {
      rootRef.current = el;
      controller.setRoot(el);
    },
    [controller],
  );
  const setRow = useCallback(
    (el: HTMLDivElement | null) => {
      controller.setRow(el);
      rowRef?.(el);
    },
    [controller, rowRef],
  );
  const setPanel = useCallback(
    (el: HTMLDivElement | null) => controller.setPanel(el),
    [controller],
  );
  useEffect(() => () => controller.dispose(), [controller]);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (e: PointerEvent): void => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      moreRef.current?.focus();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen]);

  const items = Children.toArray(children);

  return (
    <div
      {...rest}
      ref={setRoot}
      className={['ed-ovf', className].filter(Boolean).join(' ')}
      data-rows={rows}
      data-overflowing={overflowCount > 0 ? '' : undefined}
    >
      <div ref={setRow} className="ed-ovf-row" />
      <button
        ref={moreRef}
        type="button"
        className="ed-ovf-more"
        aria-label={moreLabel}
        aria-haspopup="true"
        aria-expanded={isOpen}
        aria-controls={panelId}
        hidden={overflowCount === 0}
        // Like every toolbar button: opening the menu must not take focus from
        // the block being edited, or editing ends and the toolbar disappears.
        {...activateOn(() => setOpen((was) => !was))}
      >
        <MoreIcon />
      </button>
      <div
        ref={setPanel}
        id={panelId}
        role="group"
        aria-label={moreLabel}
        className="ed-ovf-panel"
        data-align={align}
        hidden={!isOpen}
      />
      {items.map((node, i) => {
        const key =
          typeof node === 'object' && 'key' in node && node.key != null
            ? String(node.key)
            : String(i);
        return (
          <BarItem
            key={key}
            id={key}
            order={i}
            keep={items.length - i}
            controller={controller}
          >
            {node}
          </BarItem>
        );
      })}
    </div>
  );
}
