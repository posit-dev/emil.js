/**
 * Issue #371: the right-click menu on the canvas (a block, or the slide
 * background). Modeled on the filmstrip thumbnail's one (`FilmStrip.tsx`):
 * `role="menu"`, the first enabled item auto-focused, closing on Escape, an
 * outside press, window blur and scroll. `EditorCanvas` decides which items to
 * offer for the right-clicked target; this only renders and dismisses them.
 */
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { MenuShortcut, menuItemProps } from './shortcuts/MenuShortcut.js';
import type { CommandId } from './shortcuts/registry.js';

export interface CanvasMenuItem {
  label: string;
  /** The command whose shortcut the item shows, right-aligned (issue #373). */
  command?: CommandId;
  onSelect: () => void;
  disabled?: boolean;
}

export const CANVAS_CONTEXT_MENU_CLASS = 'canvas-context-menu';

/** Window event the menu's "Add element" dispatches; `AddElementMenu` opens on it. */
export const OPEN_ADD_ELEMENT_EVENT = 'emiljs:open-add-element';

export function CanvasContextMenu({
  x,
  y,
  label,
  items,
  onClose,
}: {
  x: number;
  y: number;
  label: string;
  items: CanvasMenuItem[];
  onClose: () => void;
}): React.JSX.Element {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose();
    };
    const onPointerDown = (e: PointerEvent): void => {
      if (
        !(e.target as Element | null)?.closest(`.${CANVAS_CONTEXT_MENU_CLASS}`)
      ) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('blur', onClose);
    window.addEventListener('scroll', onClose, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('blur', onClose);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [onClose]);

  const firstEnabled = items.findIndex((item) => !item.disabled);

  return createPortal(
    <div
      role="menu"
      aria-label={label}
      className={CANVAS_CONTEXT_MENU_CLASS}
      style={{
        position: 'fixed',
        left: x,
        top: y,
        display: 'flex',
        flexDirection: 'column',
        minWidth: '8rem',
        padding: '0.25rem',
        background: 'var(--ed-surface)',
        border: '1px solid var(--ed-border)',
        borderRadius: '6px',
        boxShadow: 'var(--ed-shadow-menu)',
        zIndex: 20,
      }}
    >
      {items.map((item, i) => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          autoFocus={i === firstEnabled}
          disabled={item.disabled}
          onClick={() => {
            onClose();
            item.onSelect();
          }}
          {...menuItemProps(item.command)}
        >
          {item.label}
          <MenuShortcut command={item.command} />
        </button>
      ))}
    </div>,
    document.body,
  );
}
