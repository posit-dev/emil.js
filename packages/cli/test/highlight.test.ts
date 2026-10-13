import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { build } from '../src/commands/build.js';
import { InvalidHighlightError } from '../src/errors.js';
import { loadHighlighter } from '../src/highlight.js';
import { baseCssPath, runtimeBundlePath } from '../src/paths.js';

const FENCE = '```js\nconst x = 1;\n```\n\n```python\nx = 1\n```\n';

describe('loadHighlighter', () => {
  test('none unless the deck asks for one', async () => {
    expect(await loadHighlighter({}, FENCE)).toBeUndefined();
    expect(await loadHighlighter({ highlight: false }, FENCE)).toBeUndefined();
  });

  test('an unknown highlighter is a typed error', async () => {
    await expect(
      loadHighlighter({ highlight: 'prism' as 'shiki' }, FENCE),
    ).rejects.toBeInstanceOf(InvalidHighlightError);
  });

  test('shiki loads the languages the deck uses and honors highlight-style', async () => {
    const h = await loadHighlighter(
      { highlight: 'shiki', 'highlight-style': 'github-dark' },
      FENCE,
    );
    expect(h?.highlightCode('const x = 1;', 'js')).toContain('github-dark');
    expect(h?.highlightCode('x = 1', 'python')).toContain('shiki');
    // Not used by the deck, so not loaded: falls back to plain rendering.
    expect(h?.highlightCode('fn main() {}', 'rust')).toBeUndefined();
    expect(h?.css).toContain('pre.shiki');
  });
});

// build() copies core's base.css and the runtime from dist (post-build only).
const ready = existsSync(baseCssPath()) && existsSync(runtimeBundlePath());

describe.skipIf(!ready)('build with a highlighter', () => {
  function deck(frontmatter: string): { input: string; out: string } {
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-hl-'));
    writeFileSync(
      join(dir, 'deck.md'),
      `---\n${frontmatter}\n---\n\n# Code\n\n${FENCE}`,
    );
    return { input: join(dir, 'deck.md'), out: join(dir, 'dist') };
  }

  test('highlights fences and ships the stylesheet', async () => {
    const { input, out } = deck('title: T\nhighlight: shiki');
    const highlighter = await loadHighlighter(
      { highlight: 'shiki' },
      readFileSync(input, 'utf8'),
    );
    const outFile = build(input, { out, highlighter });
    const html = readFileSync(outFile, 'utf8');
    expect(html).toContain('<pre class="shiki github-light"');
    expect(readFileSync(join(out, 'theme.css'), 'utf8')).toContain(
      'pre.shiki code',
    );
  });

  test('without a highlighter fences stay plain, and the hook does not leak', async () => {
    const { input, out } = deck('title: T');
    const highlighter = await loadHighlighter(
      { highlight: 'shiki' },
      readFileSync(input, 'utf8'),
    );
    build(input, { out, highlighter });
    const html = readFileSync(build(input, { out }), 'utf8');
    expect(html).not.toContain('shiki');
    expect(html).toContain('class="language-js"');
  });

  test('--sanitize strips the inline colors (trusted-mode only)', async () => {
    const { input, out } = deck('title: T');
    const highlighter = await loadHighlighter(
      { highlight: 'shiki' },
      readFileSync(input, 'utf8'),
    );
    const html = readFileSync(
      build(input, { out, highlighter, sanitize: true }),
      'utf8',
    );
    expect(html).not.toContain('color:#');
  });
});
