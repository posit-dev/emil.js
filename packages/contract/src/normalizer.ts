/**
 * Deterministic HTML normalizer for conformance comparison.
 *
 * Two renderers that satisfy the contract may still differ in attribute order
 * and insignificant whitespace/formatting. Normalizing both sides before
 * comparison lets fixtures assert structure without pinning trivia (contract.md
 * section 4). Normalization is idempotent: `normalize(normalize(x)) ===
 * normalize(x)`.
 *
 * Rules:
 * - Attributes are sorted alphabetically by name.
 * - `style` attribute values are canonicalized: declarations are trimmed, the
 *   `property: value` gap is normalized to a single space, empty declarations
 *   are dropped, and declarations are sorted. This lets two renderers agree on
 *   inline styles without pinning declaration spacing or order (the string
 *   emitter writes `--slide-bg: red`; React's style object serializes
 *   `--slide-bg:red`). Only custom properties (`--*`) are emitted inline in the
 *   contract, so declaration order is not semantically significant.
 * - Inside <pre> and <textarea>, text is left untouched (whitespace is
 *   significant).
 * - Elsewhere, whitespace-only text nodes are dropped, and whitespace runs
 *   inside text nodes are collapsed to a single space.
 */
import { parseFragment, serialize } from 'parse5';
import type { DefaultTreeAdapterMap } from 'parse5';

type Node = DefaultTreeAdapterMap['node'];
type ParentNode = DefaultTreeAdapterMap['parentNode'];
type ChildNode = DefaultTreeAdapterMap['childNode'];

const WHITESPACE_PRESERVING = new Set(['pre', 'textarea']);

function isElement(node: Node): node is DefaultTreeAdapterMap['element'] {
  return 'tagName' in node;
}

function isText(node: Node): node is DefaultTreeAdapterMap['textNode'] {
  return node.nodeName === '#text';
}

function hasChildNodes(node: Node): node is ParentNode {
  return 'childNodes' in node;
}

/** Canonicalize a `style` attribute value (see module rules). */
function canonicalizeStyle(value: string): string {
  return value
    .split(';')
    .map((decl) => decl.trim())
    .filter(Boolean)
    .map((decl) => decl.replace(/\s*:\s*/, ': '))
    .sort()
    .join('; ');
}

function normalizeNode(node: Node, preserveWhitespace: boolean): void {
  if (isElement(node)) {
    for (const attr of node.attrs) {
      if (attr.name === 'style') attr.value = canonicalizeStyle(attr.value);
    }
    node.attrs = [...node.attrs].sort((a, b) => (a.name < b.name ? -1 : 1));
  }

  if (!hasChildNodes(node)) return;

  const preserve =
    preserveWhitespace ||
    (isElement(node) && WHITESPACE_PRESERVING.has(node.tagName));

  const kept: ChildNode[] = [];
  for (const child of node.childNodes) {
    if (isText(child) && !preserve) {
      if (/^\s*$/.test(child.value)) {
        continue; // drop whitespace-only text nodes
      }
      child.value = child.value.replace(/\s+/g, ' ');
    }
    normalizeNode(child, preserve);
    kept.push(child);
  }
  node.childNodes = kept;
}

/** Normalize an HTML fragment to a deterministic, comparison-ready string. */
export function normalize(html: string): string {
  const fragment = parseFragment(html);
  normalizeNode(fragment, false);
  return serialize(fragment);
}
