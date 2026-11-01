import { createHash } from 'node:crypto';
import { createExtensionRegistry, renderMarkdown } from '@emiljs/core';
import { beforeAll, describe, expect, test } from 'vitest';
import type { Extension } from '@emiljs/extension';
import {
  createGraphvizExtension,
  describeGraph,
  GRAPHVIZ_OPTIONS_SCHEMA,
} from '../src/index.js';

const DOT = `digraph G {
  rankdir=LR;
  a [label="Markdown"];
  b [label="emil.js"];
  c [label="HTML"];
  a -> b -> c;
  b -> d [label="extensions"];
}`;
const FENCE = '```dot\n' + DOT + '\n```\n';

let ext: Extension;
beforeAll(async () => {
  ext = await createGraphvizExtension();
});

const render = (
  source: string,
  options: Record<string, unknown> = {},
  sanitize = false,
) => {
  const registry = createExtensionRegistry([{ extension: ext, options }], {
    mode: sanitize ? 'untrusted' : 'trusted',
  });
  const html = renderMarkdown(
    source,
    sanitize,
    null,
    undefined,
    undefined,
    registry,
  );
  return { html, registry };
};

describe('the dot fence', () => {
  test('is an apiVersion 1 extension named graphviz with a css and an options schema', () => {
    expect(ext.name).toBe('graphviz');
    expect(ext.apiVersion).toBe(1);
    expect(ext.css).toContain('.ext-graphviz-figure');
    expect(ext.optionsSchema).toEqual(GRAPHVIZ_OPTIONS_SCHEMA);
  });

  test('renders one figure with role="img", a text alternative and the SVG', () => {
    const { html } = render(FENCE);
    expect(html).toMatch(
      /<figure class="ext-graphviz-figure" data-ext-graphviz="dot" role="img" aria-label="[^"]+"><svg /,
    );
    expect(html).toContain('<polygon');
    expect(html).toContain('>Markdown</text>');
    // A top-level block keeps its anchor, on the wrapper (SPEC A46).
    expect(html).toContain('data-emiljs-anchor="b0"');
  });

  test('drops the prolog, doctype, comments and element ids', () => {
    const { html } = render(FENCE);
    expect(html).not.toMatch(/<\?xml|<!DOCTYPE|<!--/);
    expect(html).not.toMatch(/\sid="(graph|node|edge)\d*/);
  });

  test('draws in the surrounding color by default, and keeps Graphviz black with inheritColors: false', () => {
    const themed = render(FENCE).html;
    expect(themed).toContain('stroke="currentColor"');
    expect(themed).not.toContain('stroke="black"');
    expect(themed).not.toContain('fill="white"');
    const plain = render(FENCE, { inheritColors: false }).html;
    expect(plain).toContain('stroke="black"');
    expect(plain).toContain('fill="white"');
  });

  test('colors the DOT source sets itself are left alone', () => {
    const { html } = render(
      '```dot\ndigraph { a [color=red, style=filled, fillcolor=yellow]; }\n```\n',
    );
    expect(html).toContain('stroke="red"');
    expect(html).toContain('fill="yellow"');
  });

  test('a layout engine option is used, and shows in the namespace attribute', () => {
    const dot = render(FENCE).html;
    const circo = render(FENCE, { engine: 'circo' }).html;
    expect(circo).toContain('data-ext-graphviz="circo"');
    expect(circo).not.toBe(dot.replace('"dot"', '"circo"'));
  });

  test('the same source renders the same bytes every time (deterministic)', () => {
    const hash = (html: string) =>
      createHash('sha256').update(html).digest('hex');
    expect(hash(render(FENCE).html)).toBe(hash(render(FENCE).html));
  });

  test('a syntax error warns, naming the extension, and the fence stays a code block', () => {
    const { html, registry } = render('```dot\ndigraph { a -> }\n```\n');
    expect(html).toContain('<pre');
    expect(html).not.toContain('<figure');
    expect(registry.warnings.join('\n')).toMatch(
      /extension "graphviz": could not render the dot fence/,
    );
  });

  test('a bad option is a registry warning', () => {
    const { registry } = render(FENCE, { engine: 'nope' });
    expect(registry.warnings.join('\n')).toMatch(/graphviz/);
  });
});

describe('the text alternative', () => {
  test('describes the nodes and edges Graphviz drew, with their labels', () => {
    const { html } = render(FENCE);
    const alt = /aria-label="([^"]+)"/.exec(html)![1]!;
    expect(alt).toBe(
      'Directed graph with 4 nodes and 3 edges. Nodes: Markdown, emil.js, HTML, d. Edges: Markdown to emil.js; emil.js to HTML; emil.js to d (extensions).',
    );
  });

  test('an undirected graph says so', () => {
    const { html } = render('```dot\ngraph { a -- b; }\n```\n');
    expect(html).toContain(
      'aria-label="Graph with 2 nodes and 1 edge. Nodes: a, b. Edges: a to b."',
    );
  });

  test('a `// alt:` line in the source is used instead', () => {
    const { html } = render(
      '```dot\n// alt: Three steps from Markdown to HTML\ndigraph { a -> b }\n```\n',
    );
    expect(html).toContain('aria-label="Three steps from Markdown to HTML"');
  });

  test('a graph too big to list is summarized by its counts', () => {
    const nodes = Array.from({ length: 60 }, (_, i) => `node_number_${i}`);
    const dot = `digraph { ${nodes.join('; ')}; }`;
    const { html } = render('```dot\n' + dot + '\n```\n');
    expect(html).toContain('aria-label="Graph with 60 nodes and 0 edges."');
  });

  test('describeGraph reads Graphviz SVG and decodes its entities', () => {
    expect(
      describeGraph(
        '<g id="node1" class="node"><title>a&amp;b</title><text>x &lt; y</text></g>' +
          '<g id="node2" class="node"><title>c</title></g>' +
          '<g id="edge1" class="edge"><title>a&amp;b&#45;&gt;c</title></g>',
      ),
    ).toBe(
      'Directed graph with 2 nodes and 1 edge. Nodes: x < y, c. Edges: x < y to c.',
    );
  });
});

describe('untrusted mode', () => {
  test('the diagram survives the sanitizer, including role and aria-label', () => {
    const { html } = render(FENCE, {}, true);
    expect(html).toContain('<figure class="ext-graphviz-figure"');
    expect(html).toContain('data-ext-graphviz="dot"');
    expect(html).toContain('role="img"');
    expect(html).toMatch(/aria-label="Directed graph/);
    expect(html).toContain('<polygon');
    expect(html).toContain('<path');
    expect(html).toContain('>Markdown</text>');
    expect(html).toContain('viewbox=');
  });

  test('a hostile label cannot add markup', () => {
    const { html } = render(
      '```dot\ndigraph { a [label="<script>alert(1)</script>"]; }\n```\n',
      {},
      true,
    );
    expect(html).not.toMatch(/<script|alert\(1\)<\/script>/);
  });
});
