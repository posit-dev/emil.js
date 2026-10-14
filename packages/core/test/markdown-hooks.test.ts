/**
 * The `MarkdownHooks` transform slot (DESIGN §5.9, implementation/packages/core.md
 * §5/§8): core bundles no highlighter, but exposes the extension point a
 * separate package can plug one into. `setMarkdownHooks` mutates a module-level
 * singleton (`md`), so every test resets it in `afterEach` to avoid leaking
 * state into other test files.
 */
import { afterEach, describe, expect, test } from 'vitest';
import { renderMarkdown, setMarkdownHooks } from '../src/render.js';

afterEach(() => {
  setMarkdownHooks({});
});

describe('highlightCode hook', () => {
  const src = '```js\nconst x = 1;\n```\n';

  test('unset: fenced code renders escaped, unhighlighted (unchanged default)', () => {
    const html = renderMarkdown(src, false);
    expect(html).toContain('<pre><code');
    expect(html).toContain('class="language-js"');
    expect(html).toContain('const x = 1;');
    expect(html).not.toContain('<span');
  });

  test('set: fenced code content is replaced with the hook output', () => {
    setMarkdownHooks({
      highlightCode: (code, lang) =>
        `<span class="fake-hl" data-lang="${lang}">${code.trim()}</span>`,
    });
    const html = renderMarkdown(src, false);
    expect(html).toContain(
      '<span class="fake-hl" data-lang="js">const x = 1;</span>',
    );
  });

  test('hook output is not exempt from sanitizing: only allowed attrs survive', () => {
    setMarkdownHooks({
      highlightCode: (code, lang) =>
        `<span class="fake-hl" data-lang="${lang}">${code.trim()}</span>`,
    });
    const html = renderMarkdown(src, true);
    expect(html).toContain('<span class="fake-hl">const x = 1;</span>');
    expect(html).not.toContain('data-lang');
  });

  test('a highlighter <pre> keeps the block anchor (SPEC A12)', () => {
    setMarkdownHooks({
      highlightCode: (code) =>
        `<pre class="shiki" tabindex="0"><code>${code.trim()}</code></pre>`,
    });
    const html = renderMarkdown(`para\n\n${src}`, false);
    expect(html).toContain(
      '<pre data-emiljs-anchor="b1" class="shiki" tabindex="0"><code>',
    );
  });

  test('a highlighter <pre> also keeps an authored {.class}', () => {
    setMarkdownHooks({
      highlightCode: (code) =>
        `<pre class="shiki"><code>${code.trim()}</code></pre>`,
    });
    const html = renderMarkdown('```js {.wide}\nconst x = 1;\n```\n', false);
    // One `class` attribute (a second would be ignored), authored class folded in.
    expect(html).toContain(
      '<pre data-emiljs-anchor="b0" class="shiki wide"><code>const x = 1;</code></pre>',
    );
    expect(html.match(/class=/g)).toHaveLength(1);
  });

  test('a highlighter <pre> keeps the anchor exactly once, on the <pre> only', () => {
    setMarkdownHooks({
      highlightCode: (code) =>
        `<pre class="shiki"><code>${code.trim()}</code></pre>`,
    });
    const html = renderMarkdown(src, false);
    expect(html.match(/data-emiljs-anchor/g)).toHaveLength(1);
    expect(html).toContain('<pre data-emiljs-anchor="b0"');
  });

  test('a falsy return falls back to default (unhighlighted) rendering', () => {
    setMarkdownHooks({ highlightCode: () => undefined });
    const html = renderMarkdown(src, false);
    expect(html).toContain('const x = 1;');
    expect(html).not.toContain('<span');
  });

  test('clearing the hook (setMarkdownHooks({})) restores default rendering', () => {
    setMarkdownHooks({ highlightCode: (code) => `<span>${code}</span>` });
    setMarkdownHooks({});
    const html = renderMarkdown(src, false);
    expect(html).not.toContain('<span');
    expect(html).toContain('const x = 1;');
  });

  test('language tag is passed through, empty string when the fence has none', () => {
    const seen: string[] = [];
    setMarkdownHooks({
      highlightCode: (code, lang) => {
        seen.push(lang);
        return undefined;
      },
    });
    renderMarkdown('```python\nx = 1\n```\n\n```\nno lang\n```\n', false);
    expect(seen).toEqual(['python', '']);
  });
});

describe('per-call hooks', () => {
  const src = '```js\nconst x = 1;\n```\n';

  test('apply to that call only and leave no shared state behind', () => {
    const html = renderMarkdown(src, false, null, {
      highlightCode: (code) => `<span class="per-call">${code.trim()}</span>`,
    });
    expect(html).toContain('class="per-call"');
    expect(renderMarkdown(src, false)).not.toContain('per-call');
  });

  test('win over the global hook, which still applies to calls without them', () => {
    setMarkdownHooks({ highlightCode: () => '<span class="global"></span>' });
    const perCall = renderMarkdown(src, false, null, {
      highlightCode: () => '<span class="per-call"></span>',
    });
    expect(perCall).toContain('per-call');
    expect(perCall).not.toContain('global');
    expect(renderMarkdown(src, false)).toContain('global');
  });

  test('a per-call hook returning undefined falls back to plain rendering', () => {
    const html = renderMarkdown(src, false, null, {
      highlightCode: () => undefined,
    });
    expect(html).toContain('const x = 1;');
    expect(html).not.toContain('<span');
  });

  test('emit threads them through to each slide', async () => {
    const { parse } = await import('../src/parse.js');
    const { emit } = await import('../src/emit.js');
    const deck = parse(`---\ntitle: t\n---\n\n${src}`);
    const { html } = emit(deck, {
      hooks: { highlightCode: () => '<span class="per-emit"></span>' },
    });
    expect(html).toContain('per-emit');
    expect(emit(deck).html).not.toContain('per-emit');
  });
});
