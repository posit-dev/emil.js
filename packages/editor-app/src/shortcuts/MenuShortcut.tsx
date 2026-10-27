/**
 * A context menu item's shortcut, right-aligned the way native menus do it
 * (issue #373). Spread `menuItemProps(command)` on the item for
 * `aria-keyshortcuts` and a flex layout, and render `<MenuShortcut>` inside
 * it. Both are empty when the command has no binding in this runtime.
 */
import { isTauriRuntime } from '../storage/tauriAdapter.js';
import { ariaKeyShortcuts, shortcutLabel, type CommandId } from './registry.js';

/** Props for the `role="menuitem"` element carrying `command`. */
export function menuItemProps(command?: CommandId): {
  'aria-keyshortcuts'?: string;
  style?: React.CSSProperties;
} {
  if (!command) return {};
  const keys = ariaKeyShortcuts(command, { tauri: isTauriRuntime() });
  if (!keys) return {};
  return {
    'aria-keyshortcuts': keys,
    style: { display: 'flex', justifyContent: 'space-between', gap: '1.5rem' },
  };
}

export function MenuShortcut({
  command,
}: {
  command?: CommandId;
}): React.JSX.Element | null {
  const label = command
    ? shortcutLabel(command, { tauri: isTauriRuntime() })
    : undefined;
  if (!label) return null;
  // Hidden from the accessible name: `aria-keyshortcuts` carries it instead.
  return (
    <span aria-hidden="true" style={{ opacity: 0.6 }}>
      {label}
    </span>
  );
}
