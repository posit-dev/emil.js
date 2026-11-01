import { describe, expect, test } from 'vitest';
import {
  createEmbeddedHighlighter,
  EMBEDDED_LANGUAGES,
  EMBEDDED_THEMES,
} from '../src/embedded.js';
import { createShikiHighlighter } from '../src/index.js';

describe('createEmbeddedHighlighter', () => {
  test('is synchronous and highlights every bundled language', () => {
    const { highlightCode } = createEmbeddedHighlighter();
    for (const lang of EMBEDDED_LANGUAGES) {
      expect(highlightCode('x', lang), lang).toContain('<pre class="shiki');
    }
  });

  test('bundled languages answer to their aliases', () => {
    const { highlightCode } = createEmbeddedHighlighter();
    for (const alias of ['js', 'ts', 'yml', 'sh', 'py', 'md']) {
      expect(highlightCode('x', alias), alias).toContain('shiki');
    }
  });

  test('a language outside the set is plain and reported as unavailable', () => {
    const h = createEmbeddedHighlighter({
      langs: ['r', 'rust', 'julia', 'text', 'plain'],
    });
    expect(h.highlightCode('fn main() {}', 'rust')).toBeUndefined();
    expect(h.unavailable).toEqual(['rust', 'julia']);
  });

  test('has both themes, defaults to github-light, rejects others', () => {
    expect(EMBEDDED_THEMES).toEqual(['github-light', 'github-dark']);
    expect(createEmbeddedHighlighter().highlightCode('1', 'js')).toContain(
      'github-light',
    );
    expect(
      createEmbeddedHighlighter({ theme: 'github-dark' }).highlightCode(
        '1',
        'js',
      ),
    ).toContain('github-dark');
    expect(() => createEmbeddedHighlighter({ theme: 'nord' })).toThrow(
      /not available in the embedded build/,
    );
  });

  test('matches the full entry byte for byte for a shared language and theme', async () => {
    const code = 'const x: number = 1;\nexport const f = (a) => a + x;';
    const embedded = createEmbeddedHighlighter().highlightCode(code, 'ts');
    const full = (
      await createShikiHighlighter({ langs: ['ts'] })
    ).highlightCode(code, 'ts');
    expect(embedded).toBeDefined();
    expect(embedded).toBe(full);
  });
});
