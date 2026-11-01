/**
 * `@emiljs/ext-graphviz`: a `dot` fence rendered to an inline SVG at build time.
 *
 * The extension is isomorphic (the WASM is inlined in `@viz-js/viz`, no
 * filesystem, no Node built-in), so the same code runs in the CLI, the editor's
 * webview and Quarto's Deno, and renders the same bytes in all of them.
 * `@viz-js/viz` is pinned to an exact version because its SVG (Graphviz's own
 * layout) would change on an upgrade.
 *
 * Output is one `<figure role="img">` with an `aria-label` (the text
 * alternative: the author's `// alt:` line, else a description generated from
 * the graph's nodes and edges), holding the SVG. Its markup stays in the
 * extension's namespace (SPEC A46): `data-ext-graphviz` and `ext-graphviz-*`.
 */
import { defineExtension } from '@emiljs/extension';
import type { Extension } from '@emiljs/extension';
import { instance } from '@viz-js/viz';

/** The part of a `@viz-js/viz` instance the extension uses. */
export interface VizLike {
  renderString(
    input: string,
    options?: { format?: string; engine?: string },
  ): string;
}

/** The options a deck gives the extension (`extensions: [{ name: graphviz, options }]`). */
export interface GraphvizOptions {
  /** The layout engine: `dot` (default), `neato`, `fdp`, `sfdp`, `circo`, `twopi`, `osage` or `patchwork`. */
  engine?: string;
  /**
   * Draw with the surrounding text color (`currentColor`) and no white
   * background, so a diagram follows a dark theme. Colors the DOT source sets
   * itself are left alone. Default `true`.
   */
  inheritColors?: boolean;
}

export const GRAPHVIZ_OPTIONS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    engine: {
      enum: [
        'dot',
        'neato',
        'fdp',
        'sfdp',
        'circo',
        'twopi',
        'osage',
        'patchwork',
      ],
      description: 'The Graphviz layout engine (default `dot`).',
    },
    inheritColors: {
      type: 'boolean',
      description:
        'Draw with the surrounding text color and no white background, so the diagram follows the theme (default true).',
    },
  },
} as const;

/** The longest text alternative the generator writes; a bigger graph is summarized by its counts. */
const MAX_ALT = 600;

const escapeAttr = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

/** Decodes the entities Graphviz writes in an SVG `<title>` and `<text>` (`&#45;`, `&gt;`, ...). */
const decode = (s: string): string =>
  s
    .replace(/&#45;/g, '-')
    .replace(/&#(\d+);/g, (_m, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&');

const textOf = (group: string): string =>
  [...group.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)]
    .map((m) => decode(m[1]!).trim())
    .filter(Boolean)
    .join(' ');

/**
 * A text alternative for a rendered graph, read from Graphviz's own SVG (its
 * node and edge groups carry the ids and labels), so it describes what is
 * drawn rather than what the source happened to spell.
 */
export function describeGraph(svg: string): string {
  const nodes = new Map<string, string>();
  for (const m of svg.matchAll(
    /<g id="node\d+" class="node">\s*<title>([\s\S]*?)<\/title>([\s\S]*?)<\/g>/g,
  )) {
    const id = decode(m[1]!);
    nodes.set(id, textOf(m[2]!) || id);
  }
  const edges: string[] = [];
  let directed = false;
  for (const m of svg.matchAll(
    /<g id="edge\d+" class="edge">\s*<title>([\s\S]*?)<\/title>([\s\S]*?)<\/g>/g,
  )) {
    const title = decode(m[1]!);
    const arrow = title.includes('->') ? '->' : '--';
    if (arrow === '->') directed = true;
    const [from, to] = title.split(arrow).map((end) => end.split(':')[0]!);
    if (from === undefined || to === undefined) continue;
    const label = textOf(m[2]!);
    edges.push(
      `${nodes.get(from) ?? from} to ${nodes.get(to) ?? to}${label ? ` (${label})` : ''}`,
    );
  }
  const noun = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const head = `${directed ? 'Directed graph' : 'Graph'} with ${noun(nodes.size, 'node')} and ${noun(edges.length, 'edge')}.`;
  let alt = head;
  if (nodes.size > 0) alt += ` Nodes: ${[...nodes.values()].join(', ')}.`;
  if (edges.length > 0) alt += ` Edges: ${edges.join('; ')}.`;
  return alt.length <= MAX_ALT ? alt : head;
}

/** The author's own text alternative: a `// alt: ...` line in the DOT source. */
function authoredAlt(source: string): string | undefined {
  return /^[ \t]*\/\/[ \t]*alt:[ \t]*(.+?)[ \t]*$/m.exec(source)?.[1];
}

/** Graphviz's SVG without its prolog, comments and element ids, and (by default) drawn in the surrounding color. */
function tidy(svg: string, inheritColors: boolean): string {
  let out = svg.slice(svg.indexOf('<svg')).replace(/<!--[\s\S]*?-->\s*/g, '');
  // Ids repeat across diagrams (`graph0`, `node1`) and nothing refers to them.
  out = out.replace(/ id="[^"]*"/g, '');
  if (inheritColors) {
    out = out
      .replace(/<polygon fill="white" stroke="none"[^>]*\/>\s*/, '')
      .replace(/stroke="black"/g, 'stroke="currentColor"')
      .replace(/fill="black"/g, 'fill="currentColor"');
  }
  return out.trim();
}

const CSS = `.ext-graphviz-figure {
  margin: 0;
  text-align: center;
}
.ext-graphviz-figure svg {
  max-width: 100%;
  max-height: 100%;
  height: auto;
}
.ext-graphviz-figure svg text {
  fill: currentColor;
}
`;

/** The `graphviz` extension over a ready `@viz-js/viz` instance. */
export function graphvizExtension(viz: VizLike): Extension<GraphvizOptions> {
  return defineExtension<GraphvizOptions>({
    name: 'graphviz',
    apiVersion: 1,
    optionsSchema: GRAPHVIZ_OPTIONS_SCHEMA as unknown as Record<
      string,
      unknown
    >,
    css: CSS,
    build: {
      fences: {
        dot: (code, ctx) => {
          const engine = ctx.options.engine ?? 'dot';
          let svg: string;
          try {
            svg = viz.renderString(code, { format: 'svg', engine });
          } catch (err) {
            ctx.warn(
              `could not render the dot fence (${err instanceof Error ? err.message : String(err)}); it stays a code block`,
            );
            return undefined;
          }
          const alt = authoredAlt(code) ?? describeGraph(svg);
          return `<figure class="ext-graphviz-figure" data-ext-graphviz="${escapeAttr(engine)}" role="img" aria-label="${escapeAttr(alt)}">${tidy(svg, ctx.options.inheritColors !== false)}</figure>`;
        },
      },
    },
  });
}

/** Loads Graphviz (the WASM, about 10 ms) and returns the extension. */
export async function createGraphvizExtension(): Promise<
  Extension<GraphvizOptions>
> {
  return graphvizExtension(await instance());
}
