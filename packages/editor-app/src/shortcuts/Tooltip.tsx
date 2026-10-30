/**
 * Hover and focus hint that shows a command's keyboard shortcut next to a
 * control's name, e.g. `Undo (⌘Z)` (issue #373). Wraps one control:
 *
 *   <Tooltip label="Undo" command="undo"><button>Undo</button></Tooltip>
 *
 * - The binding comes from the command registry, formatted for the platform,
 *   and is also exposed as `aria-keyshortcuts` so assistive tech announces it.
 * - It appears on mouse hover (after a short delay) and on keyboard focus, not
 *   only on hover, which a native `title` cannot do. It goes away on blur, on
 *   mouse leave, on any press and on Escape, so it never traps the user.
 * - A command with no working binding in this runtime (a menu-only command in a
 *   browser tab) gets no hint, and the control is passed through untouched,
 *   unless `showLabel` is set: an icon-only control has no visible name, so it
 *   shows just its label then.
 */
import { cloneElement, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { isTauriRuntime } from '../storage/tauriAdapter.js';
import { ariaKeyShortcuts, shortcutLabel, type CommandId } from './registry.js';

const HOVER_DELAY_MS = 500;

type Child = React.ReactElement<React.HTMLAttributes<HTMLElement>>;

/** The tooltip text for a control, or `undefined` when its command has no binding here. */
export function hintText(
  label: string,
  command: CommandId,
  showLabel = false,
): string | undefined {
  const shortcut = shortcutLabel(command, { tauri: isTauriRuntime() });
  if (shortcut) return `${label} (${shortcut})`;
  return showLabel ? label : undefined;
}

export function Tooltip({
  label,
  command,
  showLabel = false,
  children,
}: {
  /** The control's name, shown before the binding. */
  label: string;
  command: CommandId;
  /** Show the label alone when the command has no binding here (for a control with no visible text). */
  showLabel?: boolean;
  children: Child;
}): React.JSX.Element {
  const text = hintText(label, command, showLabel);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const hide = (): void => {
    window.clearTimeout(timer.current);
    setAnchor(null);
  };
  const show = (el: HTMLElement): void => setAnchor(el.getBoundingClientRect());

  useEffect(() => {
    if (!anchor) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') hide();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', hide, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', hide, true);
    };
  }, [anchor]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (!text) return children;

  const props = children.props;
  const cloned = cloneElement(children, {
    'aria-keyshortcuts': ariaKeyShortcuts(command, { tauri: isTauriRuntime() }),
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
      props.onMouseEnter?.(e);
      const el = e.currentTarget;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => show(el), HOVER_DELAY_MS);
    },
    onMouseLeave: (e: React.MouseEvent<HTMLElement>) => {
      props.onMouseLeave?.(e);
      hide();
    },
    onFocus: (e: React.FocusEvent<HTMLElement>) => {
      props.onFocus?.(e);
      // Only keyboard focus: a mouse click also focuses a button, and the
      // hover hint has already had its turn.
      let keyboard = true;
      try {
        keyboard = e.currentTarget.matches(':focus-visible');
      } catch {
        // No `:focus-visible` support: show it.
      }
      if (keyboard) show(e.currentTarget);
    },
    onBlur: (e: React.FocusEvent<HTMLElement>) => {
      props.onBlur?.(e);
      hide();
    },
  } as React.HTMLAttributes<HTMLElement>);

  return (
    <>
      {cloned}
      {anchor &&
        createPortal(
          <div
            role="tooltip"
            style={{
              position: 'fixed',
              left: anchor.left + anchor.width / 2,
              top: anchor.bottom + 6,
              transform: 'translateX(-50%)',
              padding: '0.25rem 0.5rem',
              borderRadius: '4px',
              background: '#222',
              color: '#fff',
              // Portaled to `body`, outside the chrome, so it sets its own font.
              fontFamily: 'var(--ed-font)',
              fontSize: '0.75rem',
              whiteSpace: 'nowrap',
              pointerEvents: 'none',
              zIndex: 3000,
            }}
          >
            {text}
          </div>,
          document.body,
        )}
    </>
  );
}
