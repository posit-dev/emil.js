import { describe, expect, it } from 'vitest';
import {
  GESTURES,
  GESTURE_GROUPS,
  formatGestureModifiers,
  gesturesIn,
  type Gesture,
} from '../src/shortcuts/gestures.js';

describe('gesture table', () => {
  const all = GESTURES as readonly Gesture[];

  it('has unique ids', () => {
    expect(new Set(all.map((g) => g.id)).size).toBe(all.length);
  });

  it('fills every field of every row', () => {
    for (const g of all) {
      expect(g.action.trim(), `${g.id} action`).not.toBe('');
      expect(g.effect.trim(), `${g.id} effect`).not.toBe('');
      expect(g.effect.endsWith('.'), `${g.id} effect has a full stop`).toBe(
        false,
      );
    }
  });

  it('uses only known groups, and every group has a row', () => {
    for (const g of all) expect(GESTURE_GROUPS).toContain(g.group);
    for (const group of GESTURE_GROUPS) {
      expect(gesturesIn(group).length, group).toBeGreaterThan(0);
    }
  });

  it('keeps the modifier gestures the guide teaches', () => {
    const with_ = (m: string) =>
      all.filter((g) => (g.modifiers as readonly string[]).includes(m));
    // Shift: multi-select, free image ratio, group frame proportions, rotation snap, background ratio.
    expect(with_('Shift').map((g) => g.id)).toEqual([
      'multiSelect',
      'resizeFree',
      'resizeGroup',
      'rotateSnap',
      'backgroundFrame',
    ]);
    expect(with_('Alt').map((g) => g.id)).toEqual(['skipSnapping']);
  });
});

describe('formatGestureModifiers', () => {
  it('uses symbols on macOS, in macOS order', () => {
    expect(formatGestureModifiers(['Shift'], 'mac')).toBe('⇧');
    expect(formatGestureModifiers(['Mod', 'Alt'], 'mac')).toBe('⌥⌘');
  });

  it('spells the keys out elsewhere', () => {
    expect(formatGestureModifiers(['Shift'], 'other')).toBe('Shift');
    expect(formatGestureModifiers(['Mod'], 'other')).toBe('Ctrl');
    expect(formatGestureModifiers(['Space'], 'other')).toBe('Space');
  });
});
