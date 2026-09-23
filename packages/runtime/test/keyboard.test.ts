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

  test('ignores navigation keys typed inside a contentEditable element (issue #57/#129)', () => {
    const el = document.createElement('h1');
    el.contentEditable = 'true';
    document.body.appendChild(el);

    expect(resolveKey({ ...ev('ArrowRight'), target: el })).toBeNull();
    expect(resolveKey({ ...ev('ArrowLeft'), target: el })).toBeNull();
    expect(resolveKey({ ...ev(' '), target: el })).toBeNull();

    document.body.removeChild(el);
  });

  test('a contentEditable descendant also counts (isContentEditable is inherited)', () => {
    const wrapper = document.createElement('div');
    wrapper.contentEditable = 'true';
    const span = document.createElement('span');
    wrapper.appendChild(span);
    document.body.appendChild(wrapper);

    expect(resolveKey({ ...ev('ArrowRight'), target: span })).toBeNull();

    document.body.removeChild(wrapper);
  });

  test('still navigates for a non-editable target', () => {
    const section = document.createElement('section');
    document.body.appendChild(section);

    expect(resolveKey({ ...ev('ArrowRight'), target: section })).toBe(
      'nextStep',
    );

    document.body.removeChild(section);
  });

  test('ignores navigation keys typed into a form field', () => {
    const input = document.createElement('input');
    document.body.appendChild(input);

    expect(resolveKey({ ...ev('ArrowRight'), target: input })).toBeNull();

    document.body.removeChild(input);
  });
});
