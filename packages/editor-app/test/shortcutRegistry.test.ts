import { describe, expect, it } from 'vitest';
import {
  COMMANDS,
  ariaKeyShortcuts,
  formatBinding,
  matchesBinding,
  nativeAccelerator,
  nativeAccelerators,
  parseBinding,
  shortcutLabel,
  type Command,
} from '../src/shortcuts/registry.js';

function key(init: KeyboardEventInit & { code?: string }): KeyboardEvent {
  return new KeyboardEvent('keydown', init);
}

/** Every concrete binding a spec like `Shift?+ArrowUp` stands for. */
function expand(binding: string): string[] {
  const parsed = parseBinding(binding);
  const base = [
    parsed.mod ? 'Mod' : '',
    parsed.alt ? 'Alt' : '',
    parsed.key,
  ];
  if (parsed.shift === 'any') {
    return [
      base.filter(Boolean).join('+'),
      ['Shift', ...base].filter(Boolean).join('+'),
    ];
  }
  return [
    [...(parsed.shift ? ['Shift'] : []), ...base].filter(Boolean).join('+'),
  ];
}

function scopesConflict(a: Command, b: Command): boolean {
  return a.scope === b.scope || a.scope === 'global' || b.scope === 'global';
}

describe('command registry', () => {
  const commands = COMMANDS as readonly Command[];

  it('has unique command ids and native menu ids', () => {
    const ids = commands.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    const native = commands.flatMap((c) => (c.native ? [c.native.id] : []));
    expect(new Set(native).size).toBe(native.length);
  });

  it('parses every binding', () => {
    for (const c of commands) {
      for (const k of c.keys) expect(() => parseBinding(k)).not.toThrow();
    }
  });

  it('never binds the same key twice in one scope (or against a global one)', () => {
    const clashes: string[] = [];
    for (let i = 0; i < commands.length; i++) {
      for (let j = i + 1; j < commands.length; j++) {
        const a = commands[i]!;
        const b = commands[j]!;
        if (!scopesConflict(a, b)) continue;
        const bKeys = new Set(b.keys.flatMap(expand));
        for (const k of a.keys.flatMap(expand)) {
          if (bKeys.has(k)) clashes.push(`${a.id} and ${b.id}: ${k}`);
        }
      }
    }
    expect(clashes).toEqual([]);
  });
});

describe('matchesBinding', () => {
  it('treats Mod as Cmd or Ctrl and checks Shift and Alt exactly', () => {
    expect(matchesBinding(key({ key: 'z', metaKey: true }), 'Mod+Z')).toBe(
      true,
    );
    expect(matchesBinding(key({ key: 'z', ctrlKey: true }), 'Mod+Z')).toBe(
      true,
    );
    expect(matchesBinding(key({ key: 'z' }), 'Mod+Z')).toBe(false);
    expect(
      matchesBinding(
        key({ key: 'Z', ctrlKey: true, shiftKey: true }),
        'Mod+Z',
      ),
    ).toBe(false);
    expect(
      matchesBinding(
        key({ key: 'Z', ctrlKey: true, shiftKey: true }),
        'Mod+Shift+Z',
      ),
    ).toBe(true);
    expect(
      matchesBinding(key({ key: 'ArrowLeft', altKey: true }), 'Alt+ArrowLeft'),
    ).toBe(true);
  });

  it('lets Shift? bindings match with or without Shift', () => {
    expect(matchesBinding(key({ key: 'ArrowUp' }), 'Shift?+ArrowUp')).toBe(
      true,
    );
    expect(
      matchesBinding(key({ key: 'ArrowUp', shiftKey: true }), 'Shift?+ArrowUp'),
    ).toBe(true);
    expect(
      matchesBinding(key({ key: 'ArrowUp', ctrlKey: true }), 'Shift?+ArrowUp'),
    ).toBe(false);
  });

  it('matches ? whatever Shift reports, and brackets by physical key', () => {
    expect(matchesBinding(key({ key: '?', shiftKey: true }), '?')).toBe(true);
    expect(matchesBinding(key({ key: '?' }), '?')).toBe(true);
    expect(
      matchesBinding(
        key({ key: '}', code: 'BracketRight', ctrlKey: true, shiftKey: true }),
        'Mod+Shift+]',
      ),
    ).toBe(true);
    expect(
      matchesBinding(
        key({ key: ']', code: 'BracketRight', ctrlKey: true }),
        'Mod+Shift+]',
      ),
    ).toBe(false);
  });
});

describe('display', () => {
  it('formats per platform', () => {
    expect(formatBinding('Mod+Shift+Z', 'mac')).toBe('⇧⌘Z');
    expect(formatBinding('Mod+Shift+Z', 'other')).toBe('Ctrl+Shift+Z');
    expect(formatBinding('Mod+Alt+ArrowLeft', 'mac')).toBe('⌥⌘←');
    expect(formatBinding('Mod+Alt+ArrowLeft', 'other')).toBe('Ctrl+Alt+Left');
    expect(formatBinding('Shift?+ArrowUp', 'other')).toBe('Up');
    expect(formatBinding('?', 'other')).toBe('?');
  });

  it('labels only what works in the runtime', () => {
    expect(shortcutLabel('undo', { platform: 'mac' })).toBe('⌘Z');
    // Save is carried by the native menu, so a browser tab has no binding.
    expect(shortcutLabel('save', { platform: 'mac' })).toBeUndefined();
    expect(shortcutLabel('save', { platform: 'mac', tauri: true })).toBe('⌘S');
    expect(shortcutLabel('resetPosition', { tauri: true })).toBeUndefined();
  });

  it('spells aria-keyshortcuts the way ARIA does', () => {
    expect(ariaKeyShortcuts('redo', { platform: 'mac' })).toBe(
      'Meta+Shift+Z',
    );
    expect(ariaKeyShortcuts('redo', { platform: 'other' })).toBe(
      'Control+Shift+Z',
    );
    expect(ariaKeyShortcuts('editBlock')).toBe('Enter F2');
  });
});

describe('native accelerators', () => {
  it('converts bindings to Tauri syntax', () => {
    expect(nativeAccelerator('Mod+Alt+ArrowLeft')).toBe('CmdOrCtrl+Alt+Left');
    expect(nativeAccelerator('Mod+Shift+Enter')).toBe('CmdOrCtrl+Shift+Enter');
    expect(nativeAccelerator('Mod+\\')).toBe('CmdOrCtrl+\\');
  });

  it('uses the override key where the menu shows a different one', () => {
    const table = new Map(nativeAccelerators());
    expect(table.get('editor-shortcuts')).toBe('CmdOrCtrl+/');
    expect(table.get('editor-deselect')).toBe('CmdOrCtrl+Shift+A');
    expect(table.has('editor-reset-position')).toBe(false);
  });
});
