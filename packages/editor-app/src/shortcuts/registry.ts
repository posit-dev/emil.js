/**
 * The editor's command registry (issue #373): one table of every keyboard
 * shortcut, read by everything that needs to know about one. The dispatcher
 * (`dispatcher.ts`) routes `keydown` through it, `Tooltip` and the context menus
 * show a command's binding, `ShortcutsDialog` renders the cheat sheet from it,
 * and the desktop menu accelerators (`src-tauri/src/accelerators.rs`) are
 * generated from it, so the five cannot drift.
 *
 * A binding is a `+`-joined string such as `Mod+Shift+Z`: `Mod` is Cmd on macOS
 * and Ctrl elsewhere, `Shift?` means Shift is allowed but not required (the
 * handler reads `e.shiftKey`), and the last token is the key (`e.key`, except
 * `[`, `]`, `.`, `'`, `;` and `Space`, which match `e.code` so they work on any
 * layout).
 * Bindings are data, so user rebinding can replace `keys` later without
 * touching the code that handles the command.
 */

/**
 * Where a command applies. Two commands in the same scope (or either one in
 * `global`) may not share a binding (`registry.test.ts`).
 * - `global`: anywhere in the app.
 * - `canvas`: the slide canvas, focus on it or on nothing.
 * - `filmstrip`: a focused slide thumbnail.
 * - `elementList`: a focused element list row.
 * - `overlay`: owned by whichever dialog, panel or gesture is open; listed so
 *   the cheat sheet is complete, but handled by that overlay itself.
 */
export type Scope =
  'global' | 'canvas' | 'filmstrip' | 'elementList' | 'overlay';

export type Group = 'General' | 'Slides' | 'Elements' | 'View';

export interface Command {
  id: string;
  label: string;
  group: Group;
  scope: Scope;
  /** Bindings; the first is the primary one, shown in hints. Empty for a menu-only command. */
  keys: readonly string[];
  /**
   * The desktop app's native menu item that carries this command. Under Tauri
   * the menu delivers the accelerator (and dispatches a `editor-*` event the
   * owner listens for), so the dispatcher stays out of the way there. `key`
   * overrides which binding the menu shows when it is not `keys[0]`.
   */
  native?: { id: string; key?: string };
  /** Whether the dispatcher also handles it in a browser tab, where there is no native menu. Always true for a command with no `native` item. */
  web?: boolean;
  /** Handled outside the dispatcher (a library's own listener, an overlay, a gesture); listed for hints, the cheat sheet and conflict checks only. */
  external?: boolean;
  /** Fire even when the key is aimed at a text field. */
  inEditable?: boolean;
  /** Fire even while a dialog is open. */
  inDialog?: boolean;
  /** Handle without `preventDefault`, leaving the key for others (Escape). */
  passive?: boolean;
  /** Extra note appended to the cheat sheet label. */
  note?: string;
}

// Order matters: when two commands match a key in different scopes, the
// earlier one is offered it first (a selected block's Delete before the
// filmstrip's slide Delete).
export const COMMANDS = [
  // General
  {
    id: 'shortcuts',
    label: 'Show this list',
    group: 'General',
    scope: 'global',
    keys: ['?', 'Mod+/'],
    native: { id: 'editor-shortcuts', key: 'Mod+/' },
    web: true,
  },
  {
    id: 'newDeck',
    label: 'New deck',
    group: 'General',
    scope: 'global',
    keys: ['Mod+N'],
    native: { id: 'editor-new-deck' },
  },
  {
    id: 'openFolder',
    label: 'Open folder',
    group: 'General',
    scope: 'global',
    keys: ['Mod+O'],
    native: { id: 'editor-open-folder' },
  },
  {
    id: 'save',
    label: 'Save',
    group: 'General',
    scope: 'global',
    keys: ['Mod+S'],
    native: { id: 'editor-save' },
  },
  {
    id: 'saveAs',
    label: 'Save as',
    group: 'General',
    scope: 'global',
    keys: ['Mod+Shift+S'],
    native: { id: 'editor-save-as' },
  },
  {
    id: 'undo',
    label: 'Undo',
    group: 'General',
    scope: 'global',
    keys: ['Mod+Z'],
    native: { id: 'editor-undo' },
    web: true,
    external: true,
  },
  {
    id: 'redo',
    label: 'Redo',
    group: 'General',
    scope: 'global',
    keys: ['Mod+Shift+Z'],
    native: { id: 'editor-redo' },
    web: true,
    external: true,
  },
  {
    id: 'find',
    label: 'Find',
    group: 'General',
    scope: 'global',
    keys: ['Mod+F'],
    native: { id: 'editor-find' },
    web: true,
    inEditable: true,
    inDialog: true,
  },
  {
    id: 'findReplace',
    label: 'Find and replace',
    group: 'General',
    scope: 'global',
    keys: ['Mod+Alt+F', 'Mod+Shift+F'],
    native: { id: 'editor-find-replace' },
    web: true,
    inEditable: true,
    inDialog: true,
  },
  {
    id: 'viewSource',
    label: 'View source',
    group: 'General',
    scope: 'global',
    keys: ['Mod+U'],
    native: { id: 'editor-view-source' },
  },
  {
    id: 'present',
    label: 'Present',
    group: 'General',
    scope: 'global',
    keys: ['Mod+Shift+Enter'],
    native: { id: 'editor-present' },
  },
  {
    id: 'quit',
    label: 'Quit',
    group: 'General',
    scope: 'global',
    keys: ['Mod+Q'],
    native: { id: 'editor-quit' },
    external: true,
  },
  {
    id: 'escape',
    label: 'Exit present mode, close a panel or dialog',
    group: 'General',
    scope: 'overlay',
    keys: ['Escape'],
    external: true,
  },

  // Slides
  {
    id: 'prevSlide',
    label: 'Previous slide',
    group: 'Slides',
    scope: 'global',
    keys: ['Mod+Alt+ArrowLeft'],
    native: { id: 'editor-prev-slide' },
  },
  {
    id: 'nextSlide',
    label: 'Next slide',
    group: 'Slides',
    scope: 'global',
    keys: ['Mod+Alt+ArrowRight'],
    native: { id: 'editor-next-slide' },
  },
  {
    id: 'goToSlide',
    label: 'Go to slide',
    group: 'Slides',
    scope: 'global',
    keys: ['Mod+K'],
    inEditable: true,
  },
  // Elements (canvas)
  {
    id: 'selectAll',
    label: 'Select all elements',
    group: 'Elements',
    scope: 'canvas',
    keys: ['Mod+A'],
  },
  {
    id: 'deselect',
    label: 'Deselect',
    group: 'Elements',
    scope: 'canvas',
    keys: ['Escape'],
    inEditable: true,
    inDialog: true,
    passive: true,
  },
  {
    id: 'deselectAll',
    label: 'Deselect',
    group: 'Elements',
    scope: 'global',
    keys: ['Mod+Shift+A'],
    native: { id: 'editor-deselect' },
  },
  {
    id: 'resetPosition',
    label: 'Reset position',
    group: 'Elements',
    scope: 'global',
    keys: [],
    native: { id: 'editor-reset-position' },
  },
  {
    id: 'editBlock',
    label: 'Edit the selected element',
    group: 'Elements',
    scope: 'canvas',
    keys: ['Enter', 'F2'],
  },
  {
    id: 'nextPlaceholder',
    label: 'Next placeholder',
    group: 'Elements',
    scope: 'canvas',
    keys: ['Tab'],
    inEditable: true,
    inDialog: true,
  },
  {
    id: 'prevPlaceholder',
    label: 'Previous placeholder',
    group: 'Elements',
    scope: 'canvas',
    keys: ['Shift+Tab'],
    inEditable: true,
    inDialog: true,
  },
  {
    id: 'nudgeLeft',
    label: 'Nudge left',
    group: 'Elements',
    scope: 'canvas',
    keys: ['Shift?+ArrowLeft'],
    note: 'Shift for larger steps',
  },
  {
    id: 'nudgeRight',
    label: 'Nudge right',
    group: 'Elements',
    scope: 'canvas',
    keys: ['Shift?+ArrowRight'],
    note: 'Shift for larger steps',
  },
  {
    id: 'nudgeUp',
    label: 'Nudge up',
    group: 'Elements',
    scope: 'canvas',
    keys: ['Shift?+ArrowUp'],
    note: 'Shift for larger steps',
  },
  {
    id: 'nudgeDown',
    label: 'Nudge down',
    group: 'Elements',
    scope: 'canvas',
    keys: ['Shift?+ArrowDown'],
    note: 'Shift for larger steps',
  },
  {
    id: 'copyBlock',
    label: 'Copy',
    group: 'Elements',
    scope: 'canvas',
    keys: ['Mod+C'],
  },
  {
    id: 'cutBlock',
    label: 'Cut',
    group: 'Elements',
    scope: 'canvas',
    keys: ['Mod+X'],
  },
  {
    id: 'pasteBlock',
    label: 'Paste',
    group: 'Elements',
    scope: 'canvas',
    keys: ['Mod+V'],
  },
  {
    id: 'duplicateBlock',
    label: 'Duplicate',
    group: 'Elements',
    scope: 'canvas',
    keys: ['Mod+D'],
  },
  {
    id: 'deleteBlock',
    label: 'Delete',
    group: 'Elements',
    scope: 'canvas',
    keys: ['Delete', 'Backspace'],
  },
  {
    id: 'bringForward',
    label: 'Bring forward',
    group: 'Elements',
    scope: 'canvas',
    keys: ['Mod+]'],
  },
  {
    id: 'sendBackward',
    label: 'Send backward',
    group: 'Elements',
    scope: 'canvas',
    keys: ['Mod+['],
  },
  {
    id: 'bringToFront',
    label: 'Bring to front',
    group: 'Elements',
    scope: 'canvas',
    keys: ['Mod+Shift+]'],
  },
  {
    id: 'sendToBack',
    label: 'Send to back',
    group: 'Elements',
    scope: 'canvas',
    keys: ['Mod+Shift+['],
  },

  // Elements (element list)
  {
    id: 'listBackward',
    label: 'Send backward',
    group: 'Elements',
    scope: 'elementList',
    keys: ['Alt+ArrowUp'],
    note: 'element list',
  },
  {
    id: 'listForward',
    label: 'Bring forward',
    group: 'Elements',
    scope: 'elementList',
    keys: ['Alt+ArrowDown'],
    note: 'element list',
  },
  {
    id: 'listToBack',
    label: 'Send to back',
    group: 'Elements',
    scope: 'elementList',
    keys: ['Alt+Shift+ArrowUp'],
    note: 'element list',
  },
  {
    id: 'listToFront',
    label: 'Bring to front',
    group: 'Elements',
    scope: 'elementList',
    keys: ['Alt+Shift+ArrowDown'],
    note: 'element list',
  },
  {
    id: 'listDelete',
    label: 'Delete',
    group: 'Elements',
    scope: 'elementList',
    keys: ['Delete', 'Backspace'],
    note: 'element list',
  },

  // Slides (filmstrip). After the canvas block on purpose: a selected block's
  // Delete is offered the key before the focused thumbnail's slide Delete.
  {
    id: 'filmstripPrev',
    label: 'Previous slide',
    group: 'Slides',
    scope: 'filmstrip',
    keys: ['ArrowUp'],
    note: 'filmstrip',
  },
  {
    id: 'filmstripNext',
    label: 'Next slide',
    group: 'Slides',
    scope: 'filmstrip',
    keys: ['ArrowDown'],
    note: 'filmstrip',
  },
  {
    id: 'filmstripMoveUp',
    label: 'Move slide up',
    group: 'Slides',
    scope: 'filmstrip',
    keys: ['Alt+ArrowUp'],
    note: 'filmstrip',
  },
  {
    id: 'filmstripMoveDown',
    label: 'Move slide down',
    group: 'Slides',
    scope: 'filmstrip',
    keys: ['Alt+ArrowDown'],
    note: 'filmstrip',
  },
  {
    id: 'filmstripCopy',
    label: 'Copy slide',
    group: 'Slides',
    scope: 'filmstrip',
    keys: ['Mod+C'],
    note: 'filmstrip',
  },
  {
    id: 'filmstripCut',
    label: 'Cut slide',
    group: 'Slides',
    scope: 'filmstrip',
    keys: ['Mod+X'],
    note: 'filmstrip',
  },
  {
    id: 'filmstripPaste',
    label: 'Paste slide',
    group: 'Slides',
    scope: 'filmstrip',
    keys: ['Mod+V'],
    note: 'filmstrip',
  },
  {
    id: 'filmstripDuplicate',
    label: 'Duplicate slide',
    group: 'Slides',
    scope: 'filmstrip',
    keys: ['Mod+D'],
    note: 'filmstrip',
  },
  {
    id: 'filmstripDelete',
    label: 'Delete slide',
    group: 'Slides',
    scope: 'filmstrip',
    keys: ['Delete', 'Backspace'],
    note: 'filmstrip',
  },

  // View
  {
    id: 'zoomIn',
    label: 'Zoom in',
    group: 'View',
    scope: 'global',
    keys: ['Mod+='],
    native: { id: 'editor-zoom-in' },
    note: 'text size when the source pane is focused',
  },
  {
    id: 'zoomOut',
    label: 'Zoom out',
    group: 'View',
    scope: 'global',
    keys: ['Mod+-'],
    native: { id: 'editor-zoom-out' },
    note: 'text size when the source pane is focused',
  },
  {
    id: 'zoomReset',
    label: 'Actual size',
    group: 'View',
    scope: 'global',
    keys: ['Mod+0'],
    native: { id: 'editor-zoom-reset' },
    note: 'text size when the source pane is focused',
  },
  {
    id: 'pan',
    label: 'Pan the canvas',
    group: 'View',
    scope: 'overlay',
    keys: ['Space'],
    external: true,
    note: 'hold and drag',
  },
  {
    id: 'showSlides',
    label: 'Show slides',
    group: 'View',
    scope: 'global',
    keys: ['Mod+1'],
    native: { id: 'editor-sidebar-slides' },
  },
  {
    id: 'showElements',
    label: 'Show elements',
    group: 'View',
    scope: 'global',
    keys: ['Mod+2'],
    native: { id: 'editor-sidebar-elements' },
  },
  {
    id: 'toggleSidebar',
    label: 'Toggle sidebar',
    group: 'View',
    scope: 'global',
    keys: ['Mod+\\'],
    native: { id: 'editor-toggle-sidebar' },
  },
  // Canvas view toggles. The browser has no menu or toolbar entry for these, so
  // `web` makes the keys the way in there. Punctuation keys match `e.code`
  // (see `CODE_KEYS`), so they work on any layout and with Shift held, and none
  // of them is a browser default.
  {
    id: 'toggleRulers',
    label: 'Show rulers',
    group: 'View',
    scope: 'global',
    keys: ['Mod+.'],
    native: { id: 'editor-view-rulers' },
    web: true,
  },
  {
    id: 'toggleGrid',
    label: 'Show grid',
    group: 'View',
    scope: 'global',
    keys: ["Mod+'"],
    native: { id: 'editor-view-grid' },
    web: true,
  },
  {
    id: 'toggleSnapToGrid',
    label: 'Snap to grid',
    group: 'View',
    scope: 'global',
    keys: ["Mod+Shift+'"],
    native: { id: 'editor-view-snap-to-grid' },
    web: true,
  },
  {
    id: 'toggleGuides',
    label: 'Show guides',
    group: 'View',
    scope: 'global',
    keys: ['Mod+;'],
    native: { id: 'editor-view-guides' },
    web: true,
  },
  {
    id: 'toggleSmartGuides',
    label: 'Smart guides',
    group: 'View',
    scope: 'global',
    keys: ['Mod+Shift+;'],
    native: { id: 'editor-view-smart-guides' },
    web: true,
  },
  {
    id: 'clearGuides',
    label: 'Clear guides',
    group: 'View',
    scope: 'global',
    keys: ['Mod+Shift+.'],
    native: { id: 'editor-view-clear-guides' },
    web: true,
  },
] as const satisfies readonly Command[];

export type CommandId = (typeof COMMANDS)[number]['id'];

const BY_ID = new Map<string, Command>(COMMANDS.map((c) => [c.id, c]));

export function getCommand(id: CommandId): Command {
  return BY_ID.get(id)!;
}

export const GROUPS: readonly Group[] = [
  'General',
  'Slides',
  'Elements',
  'View',
];

// ---------------------------------------------------------------------------
// Bindings

export interface ParsedBinding {
  mod: boolean;
  alt: boolean;
  /** `'any'` when the binding is written `Shift?`, or the key itself is a shifted symbol. */
  shift: boolean | 'any';
  key: string;
}

const SHIFTED_KEYS = new Set(['?']);

export function parseBinding(binding: string): ParsedBinding {
  // The key is the last token, except that the key itself may be `+`.
  const parts = binding.endsWith('++')
    ? [...binding.slice(0, -2).split('+'), '+']
    : binding.split('+');
  const key = parts.pop()!;
  const parsed: ParsedBinding = { mod: false, alt: false, shift: false, key };
  for (const part of parts) {
    if (part === 'Mod') parsed.mod = true;
    else if (part === 'Alt') parsed.alt = true;
    else if (part === 'Shift') parsed.shift = true;
    else if (part === 'Shift?') parsed.shift = 'any';
    else throw new Error(`Unknown modifier "${part}" in binding "${binding}"`);
  }
  if (SHIFTED_KEYS.has(key)) parsed.shift = 'any';
  return parsed;
}

const CODE_KEYS: Record<string, string> = {
  '[': 'BracketLeft',
  ']': 'BracketRight',
  '.': 'Period',
  "'": 'Quote',
  ';': 'Semicolon',
  Space: 'Space',
};

export function matchesBinding(e: KeyboardEvent, binding: string): boolean {
  const b = parseBinding(binding);
  if ((e.metaKey || e.ctrlKey) !== b.mod) return false;
  if (e.altKey !== b.alt) return false;
  if (b.shift !== 'any' && e.shiftKey !== b.shift) return false;
  const code = CODE_KEYS[b.key];
  if (code) return e.code === code;
  return e.key.length === 1
    ? e.key.toLowerCase() === b.key.toLowerCase()
    : e.key === b.key;
}

/** Whether `e` triggers any of `id`'s bindings (ignoring where it was aimed). */
export function matchesCommand(e: KeyboardEvent, id: CommandId): boolean {
  return getCommand(id).keys.some((k) => matchesBinding(e, k));
}

// ---------------------------------------------------------------------------
// Display

export type Platform = 'mac' | 'other';

export function detectPlatform(): Platform {
  return /Mac|iPhone|iPad/.test(
    typeof navigator === 'undefined' ? '' : navigator.platform,
  )
    ? 'mac'
    : 'other';
}

const MAC_SYMBOLS: Record<string, string> = {
  Mod: '⌘',
  Shift: '⇧',
  Alt: '⌥',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Enter: '↩',
  Backspace: '⌫',
  Delete: '⌦',
  Escape: '⎋',
  Tab: '⇥',
  Space: 'Space',
};

const OTHER_NAMES: Record<string, string> = {
  Mod: 'Ctrl',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
};

/** A binding as a user reads it: `⌘⇧Z` on macOS, `Ctrl+Shift+Z` elsewhere. Optional Shift is left out. */
export function formatBinding(
  binding: string,
  platform: Platform = detectPlatform(),
): string {
  const parsed = parseBinding(binding);
  const tokens: string[] = [];
  if (parsed.mod) tokens.push('Mod');
  if (parsed.alt) tokens.push('Alt');
  if (parsed.shift === true) tokens.push('Shift');
  tokens.push(parsed.key);
  if (platform === 'mac') {
    // macOS orders modifiers Control, Option, Shift, Command.
    const order = ['Alt', 'Shift', 'Mod'];
    const mods = tokens
      .slice(0, -1)
      .sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const key = tokens[tokens.length - 1]!;
    return (
      mods.map((m) => MAC_SYMBOLS[m]).join('') +
      (MAC_SYMBOLS[key] ?? key.toUpperCase())
    );
  }
  return tokens.map((t) => OTHER_NAMES[t] ?? t).join('+');
}

/** Whether the dispatcher (or, under Tauri, the native menu) makes this command's keys work in the given runtime. */
export function isBindable(command: Command, tauri: boolean): boolean {
  if (command.keys.length === 0) return false;
  if (command.external) return true;
  if (!command.native) return true;
  return tauri || command.web === true;
}

/** The binding to show next to a command, e.g. `⌘Z`, or `undefined` when its keys don't work in this runtime. */
export function shortcutLabel(
  id: CommandId,
  options: { platform?: Platform; tauri?: boolean } = {},
): string | undefined {
  const command = getCommand(id);
  if (!isBindable(command, options.tauri ?? false)) return undefined;
  return formatBinding(command.keys[0]!, options.platform);
}

/** The value for `aria-keyshortcuts`: every binding, spelled the way the ARIA spec does (`Control+Shift+Z`). */
export function ariaKeyShortcuts(
  id: CommandId,
  options: { platform?: Platform; tauri?: boolean } = {},
): string | undefined {
  const command = getCommand(id);
  if (!isBindable(command, options.tauri ?? false)) return undefined;
  const mod =
    (options.platform ?? detectPlatform()) === 'mac' ? 'Meta' : 'Control';
  return command.keys
    .map((binding) => {
      const parsed = parseBinding(binding);
      return [
        ...(parsed.mod ? [mod] : []),
        ...(parsed.alt ? ['Alt'] : []),
        ...(parsed.shift === true ? ['Shift'] : []),
        parsed.key === 'Space' ? ' ' : parsed.key,
      ].join('+');
    })
    .join(' ');
}

// ---------------------------------------------------------------------------
// Native menu

/** A binding as a Tauri accelerator string: `CmdOrCtrl+Alt+Left`. */
export function nativeAccelerator(binding: string): string {
  const parsed = parseBinding(binding);
  const parts: string[] = [];
  if (parsed.mod) parts.push('CmdOrCtrl');
  if (parsed.alt) parts.push('Alt');
  if (parsed.shift === true) parts.push('Shift');
  parts.push(parsed.key.replace(/^Arrow/, ''));
  return parts.join('+');
}

/** Every native menu item that carries a shortcut, as `[menu id, accelerator]`, in registry order. */
export function nativeAccelerators(): [string, string][] {
  const out: [string, string][] = [];
  for (const command of COMMANDS as readonly Command[]) {
    if (!command.native) continue;
    const binding = command.native.key ?? command.keys[0];
    if (binding) out.push([command.native.id, nativeAccelerator(binding)]);
  }
  return out;
}
