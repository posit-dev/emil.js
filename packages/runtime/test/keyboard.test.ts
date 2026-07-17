import { describe, expect, test } from 'vitest';
import { resolveKey } from '../src/keyboard.js';

const ev = (key: string, mods: Partial<KeyboardEvent> = {}) => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...mods,
});

describe('resolveKey (KeyboardEvent.key, never keyCode)', () => {
  test('maps navigation keys', () => {
    expect(resolveKey(ev('ArrowRight'))).toBe('nextStep');
    expect(resolveKey(ev('ArrowLeft'))).toBe('prevStep');
    expect(resolveKey(ev('ArrowDown'))).toBe('next');
    expect(resolveKey(ev('PageUp'))).toBe('prev');
    expect(resolveKey(ev(' '))).toBe('nextStep');
    expect(resolveKey(ev('Home'))).toBe('first');
    expect(resolveKey(ev('End'))).toBe('last');
  });

  test('ignores modified and unbound keys', () => {
    expect(resolveKey(ev('ArrowRight', { ctrlKey: true }))).toBeNull();
    expect(resolveKey(ev('a'))).toBeNull();
  });
});
