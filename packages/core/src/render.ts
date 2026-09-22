/**
 * Shared, framework-neutral rendering primitives: the single source of truth
 * for how a parsed `Deck`/`Slide` maps onto the contract DOM's content and
 * attributes. Both the string emitter (`emit.ts`) and the React renderer
 * (`@emiljs/react`) consume these so the two renderers cannot drift (DESIGN
 * 5.5). This module is DOM-free and produces structured data, not markup: each
 * renderer turns it into strings or JSX in its own idiom.
 *
 * Markdown rendering (markdown-it + optional sanitize) lives here too, so there
 * is exactly one CommonMark implementation across renderers rather than reveal's
 * reimplemented-marked drift (RESEARCH; react.md §3).
 */
import * as nodeModule from 'node:module';
import MarkdownIt from 'markdown-it';
import markdownItAttrs from 'markdown-it-attrs';
import type Token from 'markdown-it/lib/token.mjs';
import type { IOptions } from 'sanitize-html';
import type { Deck, ElementPosition, Slide } from './types.js';

const md = new MarkdownIt('commonmark', { html: true });
// Unrestricted config, matching the only real-world precedent found (Quarto's
// `apps/vscode-markdownit` registers it the same way): `markdown-it-attrs` is
// not the attribute-key trust boundary, `sanitize()` below is. The one
// exception, `style`, is handled by `attachBlockAnchors` merging with rather
// than overwriting an author-set value (issue #82 plan, decision 5).
md.use(markdownItAttrs, {});

// sanitize-html (a Node/CJS module) is loaded lazily, only when the sanitizing
// (untrusted) path is used, so the common trusted path never pulls it in. The
// `node:module` import above is a namespace import, not `{ createRequire }`:
// browser bundlers (Vite, webpack) externalize Node builtins as a stub that
// throws on property access, and a named import gets destructured eagerly at
// module-load time by their CJS interop, defeating the laziness and breaking
// module load entirely for any client-side consumer (e.g. @emiljs/react in a
// browser app) even when sanitize() is never called. Reading the property off
// the namespace object defers the access to inside this function, so it's
// only ever touched on the sanitizing path, matching the comment above.
type SanitizeFn = (html: string, opts: IOptions) => string;
let _sanitize: SanitizeFn | undefined;
function sanitize(html: string): string {
  if (!_sanitize) {
    _sanitize = nodeModule.createRequire(import.meta.url)(
      'sanitize-html',
    ) as SanitizeFn;
  }
  return _sanitize(html, SANITIZE_OPTIONS);
}

const SANITIZE_OPTIONS: IOptions = {
  allowedTags: [
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'p',
    'blockquote',
    'ul',
    'ol',
    'li',
    'hr',
    'pre',
    'code',
    'em',
    'strong',
    'del',
    'a',
    'img',
    'table',
    'thead',
    'tbody',
    'tr',
    'th',
    'td',
    'span',
    'br',
  ],
  allowedAttributes: {
    '*': [
      'class',
      'id',
      'data-fragment',
      'data-fragment-index',
      'data-emiljs-anchor',
      'data-emiljs-positioned',
      'style',
    ],
    a: ['href', 'title'],
    img: ['src', 'alt', 'title'],
  },
  // `style` above is allowed only insofar as it matches these four properties
  // (SPEC A13): a percentage-only allowlist, not a general style escape hatch.
  // The values themselves are always ours (formatted from `positions:` numbers
  // by attachBlockAnchors below), never author-authored raw CSS passed through
  // verbatim, but the regex keeps the sanitizing path's guarantee intact even
  // if that ever changes.
  allowedStyles: {
    '*': {
      '--emiljs-pos-x': [/^-?\d+(\.\d+)?%$/],
      '--emiljs-pos-y': [/^-?\d+(\.\d+)?%$/],
      '--emiljs-pos-w': [/^-?\d+(\.\d+)?%$/],
      '--emiljs-pos-h': [/^-?\d+(\.\d+)?%$/],
    },
  },
  // Drop <script>/<style> content entirely rather than leaving the text behind.
  nonTextTags: ['script', 'style', 'textarea', 'noscript'],
};

/**
 * `markdown-it-attrs` only assigns literal attributes; it has no concept of a
 * magic class. This walks every token after parse and:
 * - translates the `.fragment` shorthand class into `data-fragment="true"`
 *   (issue #82 plan: fragment authoring sugar), rather than passing `fragment`
 *   through as a real CSS class;
 * - validates `data-fragment-index`, when present, is a non-negative integer.
 */
function processAttributeTokens(tokens: Token[]): void {
  for (const token of tokens) {
    const classAttr = token.attrGet('class');
    if (classAttr) {
      const classes = classAttr.split(/\s+/).filter(Boolean);
      const fragmentIndex = classes.indexOf('fragment');
      if (fragmentIndex !== -1) {
        classes.splice(fragmentIndex, 1);
        token.attrSet('data-fragment', 'true');
        if (classes.length) {
          token.attrSet('class', classes.join(' '));
        } else {
          // `classAttr` was truthy, so `token.attrs` is known to exist and
          // contain a `class` entry to remove.
          const attrs = token.attrs!;
          attrs.splice(
            attrs.findIndex(([name]) => name === 'class'),
            1,
          );
        }
      }
    }

    const fragmentIndexAttr = token.attrGet('data-fragment-index');
    if (fragmentIndexAttr != null && !/^\d+$/.test(fragmentIndexAttr)) {
      throw new Error(
        `data-fragment-index must be a non-negative integer, got "${fragmentIndexAttr}"`,
      );
    }
  }
}

/** A slide's top-level block, anchored by source line range (contract SPEC A12). */
export interface BlockAnchor {
  /** Positional, slide-scoped id (`b0`, `b1`, …), in source order. */
  anchor: string;
  /** 0-based, inclusive-exclusive source line range within the slide body. */
  startLine: number;
  endLine: number;
}

/** Format a `positions:` percentage (SPEC A13) as a CSS percentage value. */
function pct(n: number): string {
  return `${n}%`;
}

/**
 * Build the `--emiljs-pos-*` inline declaration for a block's position entry
 * (SPEC A13), omitting axes the author didn't set so each keeps its normal
 * in-flow value via the vocabulary CSS's `var(…, auto)` fallback.
 */
function positionStyle(position: ElementPosition): string {
  const decls: string[] = [];
  if (position.x != null) decls.push(`--emiljs-pos-x: ${pct(position.x)}`);
  if (position.y != null) decls.push(`--emiljs-pos-y: ${pct(position.y)}`);
  if (position.w != null) decls.push(`--emiljs-pos-w: ${pct(position.w)}`);
  if (position.h != null) decls.push(`--emiljs-pos-h: ${pct(position.h)}`);
  return decls.join('; ');
}

/**
 * Tag each top-level block token with `data-emiljs-anchor` (SPEC A12) and
 * return the anchor/line-range map, so the DOM (via the attribute) and the
 * parsed model (via this return value) agree on the same positional ids.
 * "Top-level" is markdown-it's `level === 0`: a block directly inside the
 * slide body, not nested in a list/blockquote/table. When `positions` names an
 * anchor (SPEC A13), the same token also gets `data-emiljs-positioned` and the
 * `--emiljs-pos-*` custom properties the bundled vocabulary CSS consumes.
 */
function attachBlockAnchors(
  tokens: Token[],
  positions?: Record<string, ElementPosition>,
): BlockAnchor[] {
  const blocks: BlockAnchor[] = [];
  for (const token of tokens) {
    // Raw HTML blocks (the DESIGN §5.7 trust-boundary escape hatch) render
    // their content verbatim, with no element to attach an attribute to.
    if (token.type === 'html_block') continue;
    if (token.level === 0 && token.nesting !== -1 && token.map) {
      const anchor = `b${blocks.length}`;
      token.attrSet('data-emiljs-anchor', anchor);
      const position = positions?.[anchor];
      if (position) {
        token.attrSet('data-emiljs-positioned', 'true');
        // Merge, don't overwrite: an author-set `{style=...}` (issue #82 plan,
        // decision 5) is appended after the position declarations, so it wins
        // on any overlapping property while positions still applies otherwise.
        const posStyle = positionStyle(position);
        const authorStyle = token.attrGet('style');
        token.attrSet(
          'style',
          authorStyle ? `${posStyle}; ${authorStyle}` : posStyle,
        );
      }
      blocks.push({ anchor, startLine: token.map[0], endLine: token.map[1] });
    }
  }
  return blocks;
}

/** Render a slide's Markdown body to a contract-content HTML string. */
export function renderMarkdown(
  source: string,
  doSanitize: boolean,
  positions?: Record<string, ElementPosition>,
): string {
  const tokens = md.parse(source, {});
  processAttributeTokens(tokens);
  attachBlockAnchors(tokens, positions);
  const html = md.renderer.render(tokens, md.options, {});
  return doSanitize ? sanitize(html) : html;
}

/** The block anchor/line-range map for a slide body (contract SPEC A12). */
export function blockAnchors(source: string): BlockAnchor[] {
  const tokens = md.parse(source, {});
  processAttributeTokens(tokens);
  return attachBlockAnchors(tokens);
}

/** One inline custom-property declaration as an ordered [property, value] pair. */
export type StyleEntry = readonly [property: string, value: string];

/**
 * Token overrides authored under the `style:` key become `--emiljs-<name>`
 * custom-property declarations (the cascade substrate, DESIGN 5.6). The theme,
 * not core, supplies each property's meaning.
 */
function tokenEntries(
  style: Record<string, unknown> | undefined,
): StyleEntry[] {
  if (!style) return [];
  return Object.entries(style).map(
    ([key, value]) => [`--emiljs-${key}`, String(value)] as StyleEntry,
  );
}

/**
 * A slide's inline style declarations, in contract order: the per-slide
 * background (`--slide-bg`, SPEC A3) first, then `style:` token overrides.
 */
export function slideStyleEntries(slide: Slide): StyleEntry[] {
  const entries: StyleEntry[] = [];
  if (slide.config.background) {
    entries.push(['--slide-bg', slide.config.background]);
  }
  entries.push(...tokenEntries(slide.config.style));
  return entries;
}

/**
 * Document-scope inline style declarations on the container: canvas `aspect`
 * (as `--emiljs-aspect`) first, then document-scope `style:` token overrides
 * (the top of the cascade, DESIGN 5.6).
 */
export function containerStyleEntries(deck: Deck): StyleEntry[] {
  const entries: StyleEntry[] = [];
  if (deck.frontmatter.aspect != null) {
    entries.push(['--emiljs-aspect', String(deck.frontmatter.aspect)]);
  }
  entries.push(...tokenEntries(deck.frontmatter.style));
  return entries;
}

/** The full class list for a slide's `<section>` (the base `slide` class first). */
export function slideClasses(slide: Slide): string[] {
  return ['slide', ...slide.config.class];
}

/** The space-separated `data-variant` value, or null when the slide has none. */
export function slideVariant(slide: Slide): string | null {
  return slide.config.variant.length ? slide.config.variant.join(' ') : null;
}

/** The `aria-label` for a slide at a 0-based index within a deck of `total`. */
export function slideAriaLabel(index: number, total: number): string {
  return `Slide ${index + 1} of ${total}`;
}
