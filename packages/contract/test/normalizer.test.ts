import { describe, expect, test } from 'vitest';
import { normalize } from '../src/normalizer.js';

describe('normalize', () => {
  test('is idempotent', () => {
    const messy = `
      <div class="emiljs"   data-mode="scroll">
        <section  id="s1"  class="slide">
          <h1>Hello</h1>
        </section>
      </div>`;
    const once = normalize(messy);
    expect(normalize(once)).toBe(once);
  });

  test('sorts attributes deterministically', () => {
    const a = normalize(
      '<section class="slide" id="s1" data-variant="x"></section>',
    );
    const b = normalize(
      '<section id="s1" data-variant="x" class="slide"></section>',
    );
    expect(a).toBe(b);
  });

  test('collapses insignificant whitespace between blocks', () => {
    const pretty = normalize(
      '<div class="emiljs">\n  <section class="slide"></section>\n</div>',
    );
    const flat = normalize(
      '<div class="emiljs"><section class="slide"></section></div>',
    );
    expect(pretty).toBe(flat);
  });

  test('collapses whitespace runs inside text', () => {
    expect(normalize('<p>a    b\n\tc</p>')).toBe(normalize('<p>a b c</p>'));
  });

  test('preserves whitespace inside <pre>', () => {
    const code = '<pre><code>line 1\n    indented</code></pre>';
    expect(normalize(code)).toContain('line 1\n    indented');
  });
});
