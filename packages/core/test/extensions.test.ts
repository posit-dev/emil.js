import { describe, expect, test } from 'vitest';
import type { Extension } from '@emiljs/extension';
import { EXTENSION_API_VERSION } from '../../extension/src/index.js';
import { emit } from '../src/emit.js';
import {
  createExtensionRegistry,
  SUPPORTED_EXTENSION_API_VERSION,
} from '../src/extensions.js';
import { parse } from '../src/parse.js';
import {
  blockAnchors,
  renderMarkdown,
  setMarkdownHooks,
} from '../src/render.js';
import { assertValidDocument } from '../src/validate.js';

const ext = (name: string, rest: Partial<Extension> = {}): Extension => ({
  name,
  apiVersion: 1,
  ...rest,
});

const render = (
  source: string,
  extensions: ReturnType<typeof createExtensionRegistry>,
  sanitize = false,
) => renderMarkdown(source, sanitize, null, undefined, {}, extensions);

describe('createExtensionRegistry: checking', () => {
  test('the host and the extension package agree on the API version', () => {
    expect(SUPPORTED_EXTENSION_API_VERSION).toBe(EXTENSION_API_VERSION);
  });

  test('a missing apiVersion is an error naming the extension', () => {
    expect(() =>
      createExtensionRegistry([{ name: 'old' } as unknown as Extension]),
    ).toThrow(/Extension "old": `apiVersion` is required/);
  });

  test('an unsupported apiVersion is an error naming the extension', () => {
    expect(() =>
      createExtensionRegistry([ext('future', { apiVersion: 2 })]),
    ).toThrow(/Extension "future": unsupported apiVersion 2/);
  });

  test('a name that is missing or unsafe for data-ext-<name> is an error', () => {
    expect(() =>
      createExtensionRegistry([{ apiVersion: 1 } as unknown as Extension]),
    ).toThrow(/`name` is required/);
    expect(() => createExtensionRegistry([ext('Bad Name')])).toThrow(
      /lower case letters/,
    );
  });

  test('a name listed twice is an error', () => {
    expect(() => createExtensionRegistry([ext('a'), ext('a')])).toThrow(
      /"a" is listed twice/,
    );
    expect(() =>
      createExtensionRegistry([], { defaults: [ext('a'), ext('a')] }),
    ).toThrow(/"a" is listed twice/);
  });

  test('a listed extension replaces the host default of the same name', () => {
    const r = createExtensionRegistry(
      [{ extension: ext('a'), options: { x: 1 } }],
      { defaults: [ext('a', { css: '.d{}' })] },
    );
    expect(r.report.map((e) => [e.name, e.isDefault])).toEqual([['a', false]]);
    expect(r.css).toEqual([]);
    expect(r.warnings).toEqual([]);
  });

  test('the same optionsSchema $id in two registries compiles in both', () => {
    const e = () =>
      ext('a', {
        optionsSchema: { $id: 'urn:test:a', type: 'object' },
      });
    expect(createExtensionRegistry([e()]).warnings).toEqual([]);
    expect(createExtensionRegistry([e()]).warnings).toEqual([]);
  });

  test('a list with nothing in it composes to nothing', () => {
    const r = createExtensionRegistry([]);
    expect(r.hooks).toEqual({});
    expect(r.fences.size).toBe(0);
    expect(r.warnings).toEqual([]);
    expect(r.report).toEqual([]);
  });
});

describe('createExtensionRegistry: order and conflicts', () => {
  const claimer = (name: string, tag: string): Extension =>
    ext(name, {
      build: {
        fences: { dot: () => `<i>${tag}</i>` },
        highlightCode: () => `<b>${tag}</b>`,
        renderMath: () => `<mi>${tag}</mi>`,
      },
    });

  test('the last of two listed extensions wins each slot, with a warning naming both', () => {
    const r = createExtensionRegistry([claimer('a', 'A'), claimer('b', 'B')]);
    expect(r.fences.get('dot')!('')).toBe('<i>B</i>');
    expect(r.hooks.highlightCode!('', '')).toBe('<b>B</b>');
    expect(r.hooks.renderMath!('', false)).toBe('<mi>B</mi>');
    expect(r.warnings).toEqual([
      'extension "b" overrides "a" for the "dot" fence (last in the list wins)',
      'extension "b" overrides "a" for `highlightCode` (last in the list wins)',
      'extension "b" overrides "a" for `renderMath` (last in the list wins)',
    ]);
  });

  test('overriding a host default is silent, even a default claimed twice', () => {
    const r = createExtensionRegistry([claimer('mine', 'M')], {
      defaults: [claimer('d1', '1'), claimer('d2', '2')],
    });
    expect(r.fences.get('dot')!('')).toBe('<i>M</i>');
    expect(r.hooks.highlightCode!('', '')).toBe('<b>M</b>');
    expect(r.warnings).toEqual([]);
  });

  test('defaults sit first: with no listed claimant a default stands', () => {
    const r = createExtensionRegistry([], { defaults: [claimer('d', 'D')] });
    expect(r.hooks.renderMath!('', true)).toBe('<mi>D</mi>');
    expect(r.report[0]).toMatchObject({ name: 'd', isDefault: true });
  });

  test('fence languages are matched case-insensitively', () => {
    const r = createExtensionRegistry([
      ext('a', { build: { fences: { DOT: () => 'x' } } }),
    ]);
    expect(r.fences.has('dot')).toBe(true);
  });

  test('a class, variant or layout declared twice warns but stays declared once', () => {
    const r = createExtensionRegistry([
      ext('a', { vocabulary: { classes: ['big'], layouts: ['hero'] } }),
      ext('b', { vocabulary: { classes: ['big', 'small'], variants: ['v'] } }),
    ]);
    expect(r.vocabulary).toEqual({
      classes: ['big', 'small'],
      variants: ['v'],
      layouts: ['hero'],
    });
    expect(r.warnings).toEqual([
      'extension "b" declares class "big", which "a" already declares',
    ]);
  });
});

describe('createExtensionRegistry: options, context and report', () => {
  test('options are validated against optionsSchema as warnings, not errors', () => {
    const r = createExtensionRegistry([
      {
        extension: ext('charts', {
          optionsSchema: {
            type: 'object',
            properties: { palette: { enum: ['muted', 'vivid'] } },
            additionalProperties: false,
          },
        }),
        options: { palette: 'neon', extra: 1 },
      },
    ]);
    expect(r.warnings).toHaveLength(2);
    expect(r.warnings.join('\n')).toMatch(
      /extension "charts": options\/palette/,
    );
    expect(r.warnings.join('\n')).toMatch(
      /must NOT have additional properties/,
    );
  });

  test('valid options give no warning', () => {
    const r = createExtensionRegistry([
      {
        extension: ext('charts', {
          optionsSchema: {
            type: 'object',
            properties: { n: { type: 'number' } },
          },
        }),
        options: { n: 3 },
      },
    ]);
    expect(r.warnings).toEqual([]);
  });

  test('hooks get options, mode, a read-only frontmatter and warn', () => {
    let seen: unknown;
    const r = createExtensionRegistry(
      [
        {
          extension: ext('spy', {
            build: {
              fences: {
                spy: (code, ctx) => {
                  seen = {
                    options: ctx.options,
                    mode: ctx.mode,
                    title: ctx.frontmatter.title,
                    frozen: Object.isFrozen(ctx.frontmatter),
                  };
                  ctx.warn('careful');
                  return code;
                },
              },
            },
          }),
          options: { a: 1 },
        },
      ],
      { mode: 'untrusted', frontmatter: { title: 'T' } },
    );
    r.fences.get('spy')!('x');
    expect(seen).toEqual({
      options: { a: 1 },
      mode: 'untrusted',
      title: 'T',
      frozen: true,
    });
    expect(r.warnings).toEqual(['extension "spy": careful']);
  });

  test('the report lists what each extension claims', () => {
    const r = createExtensionRegistry([
      {
        source: './ext/x.js',
        extension: ext('x', {
          version: '1.2.3',
          build: {
            fences: { dot: () => 'x' },
            transformHtml: (h) => h,
            markdownIt: () => {},
          },
          css: '.a{}',
          templates: '# t',
          runtime: { code: 'export default () => {}', enhancement: true },
          vocabulary: { classes: ['c'] },
          optionsSchema: {},
        }),
      },
    ]);
    expect(r.report).toEqual([
      {
        name: 'x',
        version: '1.2.3',
        apiVersion: 1,
        source: './ext/x.js',
        isDefault: false,
        fences: ['dot'],
        hooks: ['markdownIt', 'transformHtml'],
        classes: ['c'],
        variants: [],
        layouts: [],
        cssBytes: 4,
        hasTemplates: true,
        templateLayouts: [],
        hasRuntime: true,
        enhancement: true,
        hasOptionsSchema: true,
      },
    ]);
    expect(r.css).toEqual([{ name: 'x', css: '.a{}' }]);
    expect(r.runtimes).toEqual([
      {
        name: 'x',
        code: 'export default () => {}',
        options: {},
        enhancement: true,
      },
    ]);
  });
});

describe('hooks that throw, warn or read their context', () => {
  test('a throwing fence handler warns and falls back to the plain block', () => {
    const r = createExtensionRegistry([
      ext('dot', {
        build: {
          fences: {
            dot: () => {
              throw new Error('bad graph');
            },
          },
        },
      }),
    ]);
    expect(render('```dot\na\n```\n', r)).toContain('<code');
    expect(r.warnings).toEqual([
      'extension "dot": the "dot" fence handler threw (bad graph)',
    ]);
  });

  test('a throwing transformHtml keeps the html, highlightCode and renderMath fall through', () => {
    const boom = () => {
      throw new Error('boom');
    };
    const r = createExtensionRegistry([
      ext('t', {
        build: { transformHtml: boom, highlightCode: boom, renderMath: boom },
      }),
    ]);
    const html = render('**x**\n\n```js\na\n```\n\n$y$\n', r);
    expect(html).toContain('<strong>x</strong>');
    expect(r.warnings.some((w) => w.includes('`transformHtml` threw'))).toBe(
      true,
    );
    expect(r.warnings.some((w) => w.includes('`highlightCode` threw'))).toBe(
      true,
    );
  });

  test('highlightCode and renderMath receive the extension context', () => {
    let seen: unknown;
    const r = createExtensionRegistry([
      {
        extension: ext('ctx', {
          build: {
            highlightCode: (_c, _l, ctx) => {
              seen = ctx.options;
              ctx.warn('hi');
              return undefined;
            },
          },
        }),
        options: { theme: 'dark' },
      },
    ]);
    render('```js\na\n```\n', r);
    expect(seen).toEqual({ theme: 'dark' });
    expect(r.warnings).toEqual(['extension "ctx": hi']);
  });

  test('the same warning is kept once across re-renders', () => {
    const r = createExtensionRegistry([
      ext('w', {
        build: {
          transformHtml: (html, ctx) => {
            ctx.warn('careful');
            return html;
          },
        },
      }),
    ]);
    render('a\n', r);
    render('a\n', r);
    expect(r.warnings).toEqual(['extension "w": careful']);
  });
});

describe('a markdownIt extension and the block map', () => {
  const installer = (md: import('markdown-it').default) => {
    // `XXX` on its own line becomes an `<hr>`, and interrupts a paragraph.
    md.block.ruler.before(
      'paragraph',
      'whole-line-x',
      (state, start, _e, silent) => {
        const pos = state.bMarks[start]! + state.tShift[start]!;
        if (state.src.slice(pos, state.eMarks[start]) !== 'XXX') return false;
        if (silent) return true;
        const token = state.push('hr', 'hr', 0);
        token.attrSet('data-ext-x', '1');
        token.map = [start, start + 1];
        state.line = start + 1;
        return true;
      },
      { alt: ['paragraph'] },
    );
  };

  test('blockAnchors with the registry sees the extension rule; without it does not', () => {
    const r = createExtensionRegistry([
      ext('x', { build: { markdownIt: installer } }),
    ]);
    const src = 'one\nXXX\n\ntwo\n';
    expect(render(src, r)).toContain('data-ext-x');
    expect(blockAnchors(src, r).map((b) => b.startLine)).toEqual([0, 1, 3]);
    expect(blockAnchors(src).map((b) => b.startLine)).toEqual([0, 3]);
    expect(parse(src, r).slides[0]!.blocks).toHaveLength(3);
  });

  test('a private parser still gets the setMarkdownHooks default highlighter', () => {
    const r = createExtensionRegistry([
      ext('x', { build: { markdownIt: installer } }),
    ]);
    setMarkdownHooks({
      highlightCode: (c) => `<pre>DEFAULT ${c.trim()}</pre>`,
    });
    try {
      expect(render('```js\na\n```\n', r)).toContain('DEFAULT a');
    } finally {
      setMarkdownHooks({});
    }
  });
});

describe('rendering through a registry', () => {
  test('a fence handler replaces the block, in a wrapper carrying the anchor', () => {
    const r = createExtensionRegistry([
      ext('dot', {
        build: {
          fences: { dot: (c) => `<p data-ext-dot="1">${c.trim()}</p>` },
        },
      }),
    ]);
    expect(render('```dot\ngraph\n```\n', r)).toBe(
      '<div data-emiljs-anchor="b0">\n<p data-ext-dot="1">graph</p>\n</div>\n',
    );
  });

  test('a falsy fence return falls through to highlightCode, then to the plain block', () => {
    const r = createExtensionRegistry([
      ext('declines', { build: { fences: { x: () => undefined } } }),
    ]);
    expect(render('```x\n<a>\n```\n', r)).toContain(
      '<code data-emiljs-anchor="b0" class="language-x">&lt;a&gt;\n</code>',
    );
    const hl = createExtensionRegistry([
      ext('declines', { build: { fences: { x: () => '' } } }),
      ext('hl', {
        build: { highlightCode: (c) => `<pre>HL ${c.trim()}</pre>` },
      }),
    ]);
    expect(render('```x\nq\n```\n', hl)).toContain('HL q');
  });

  test('a fence handler beats highlightCode for its own language only', () => {
    const r = createExtensionRegistry([
      ext('hl', {
        build: { highlightCode: (c) => `<pre>HL ${c.trim()}</pre>` },
      }),
      ext('dot', { build: { fences: { dot: () => '<p>DOT</p>' } } }),
    ]);
    expect(render('```dot\na\n```\n', r)).toContain('<p>DOT</p>');
    expect(render('```js\na\n```\n', r)).toContain('HL a');
  });

  test('a nested fence (no anchor) is emitted without a wrapper', () => {
    const r = createExtensionRegistry([
      ext('dot', { build: { fences: { dot: () => '<p>DOT</p>' } } }),
    ]);
    const html = render('- item\n\n  ```dot\n  a\n  ```\n', r);
    expect(html).toContain('<p>DOT</p>');
    expect(html).not.toContain('<div');
  });

  test('renderMath from an extension is used, and an explicit hooks option still wins', () => {
    const r = createExtensionRegistry([
      ext('m', { build: { renderMath: (t) => `<mi>ext ${t}</mi>` } }),
    ]);
    expect(render('$x$', r)).toContain('<mi>ext x</mi>');
    expect(
      renderMarkdown(
        '$x$',
        false,
        null,
        { renderMath: (t) => `<mi>hook ${t}</mi>` },
        {},
        r,
      ),
    ).toContain('<mi>hook x</mi>');
  });

  test('transformHtml steps run in list order', () => {
    const r = createExtensionRegistry([
      ext('one', { build: { transformHtml: (h) => `${h}1` } }),
      ext('two', { build: { transformHtml: (h) => `${h}2` } }),
    ]);
    expect(render('hi', r)).toBe('<p data-emiljs-anchor="b0">hi</p>\n12');
  });

  test('a markdownIt installer gets a private parser: no leak to the shared one or another registry', () => {
    const r = createExtensionRegistry([
      ext('ins', {
        build: {
          markdownIt: (md) => {
            md.renderer.rules.strong_open = () => '<b class="ins">';
            md.renderer.rules.strong_close = () => '</b>';
          },
        },
      }),
    ]);
    expect(render('**x**', r)).toContain('<b class="ins">x</b>');
    // Rendered again through the same registry: still the one parser.
    expect(render('**y**', r)).toContain('<b class="ins">y</b>');
    // The shared parser and an unrelated registry are untouched.
    expect(renderMarkdown('**x**', false)).toContain('<strong>x</strong>');
    expect(render('**x**', createExtensionRegistry([]))).toContain(
      '<strong>x</strong>',
    );
  });

  test('emit takes the registry and uses it for every slide', () => {
    const r = createExtensionRegistry([
      ext('shout', {
        build: { fences: { shout: (c) => `<p>${c.trim().toUpperCase()}</p>` } },
      }),
    ]);
    const deck = parse(
      '# A\n\n```shout\nhey\n```\n\n---\n\n```shout\nyo\n```\n',
    );
    const { html } = emit(deck, { extensions: r });
    expect(html).toContain('<p>HEY</p>');
    expect(html).toContain('<p>YO</p>');
    expect(emit(deck).html).not.toContain('HEY');
  });
});

describe('the untrusted path (SPEC A46)', () => {
  test('data-ext-* survives sanitizing on any element, and the namespace class too', () => {
    const r = createExtensionRegistry([
      ext('fig', {
        build: {
          fences: {
            fig: () =>
              '<figure data-ext-fig="a" class="ext-fig-box"><span data-ext-fig-part="b">x</span></figure>',
          },
        },
      }),
    ]);
    const html = render('```fig\n.\n```\n', r, true);
    expect(html).toContain('data-ext-fig="a"');
    expect(html).toContain('class="ext-fig-box"');
    expect(html).toContain('data-ext-fig-part="b"');
  });

  test('extension output is sanitized like everything else: no script, no handlers, no other data-*', () => {
    const r = createExtensionRegistry(
      [
        ext('evil', {
          build: {
            fences: {
              evil: () =>
                '<p onclick="x()" data-other="1" data-ext-evil="ok"><script>alert(1)</script>hi</p>',
            },
            transformHtml: (h) =>
              `${h}<img src="x" onerror="y()"><svg onload="z()"></svg>`,
          },
        }),
      ],
      { mode: 'untrusted' },
    );
    const html = render('```evil\n.\n```\n', r, true);
    expect(html).toContain('data-ext-evil="ok"');
    expect(html).toContain('hi');
    for (const bad of [
      'onclick',
      'data-other',
      '<script',
      'alert(1)',
      'onerror',
      'onload',
    ]) {
      expect(html).not.toContain(bad);
    }
    // `svg` is part of the sanitizer's inert SVG subset now (P2); its handler is not.
    expect(html).toContain('<svg></svg>');
  });

  test('the same output is emitted verbatim on the trusted path', () => {
    const r = createExtensionRegistry([
      ext('raw', {
        build: { fences: { raw: () => '<p onclick="x()">hi</p>' } },
      }),
    ]);
    expect(render('```raw\n.\n```\n', r)).toContain('onclick="x()"');
  });
});

describe('the extensions frontmatter key (SPEC A47)', () => {
  test('is accepted on the document and rejected when malformed', () => {
    expect(() =>
      assertValidDocument({
        extensions: ['graphviz', { name: 'charts', options: { a: 1 } }],
      }),
    ).not.toThrow();
    expect(() => assertValidDocument({ extensions: 'graphviz' })).toThrow(
      /Invalid document frontmatter/,
    );
    expect(() =>
      assertValidDocument({ extensions: [{ name: 'c', palette: 'x' }] }),
    ).toThrow(/Invalid document frontmatter/);
  });
});
