import { createExtensionRegistry, renderMarkdown } from '@emiljs/core';
import { describe, expect, test } from 'vitest';
import { katexExtension } from '../src/index.js';

describe('katexExtension', () => {
  test('is an apiVersion 1 extension named katex with a renderMath hook', () => {
    const ext = katexExtension();
    expect(ext.name).toBe('katex');
    expect(ext.apiVersion).toBe(1);
    expect(typeof ext.build?.renderMath).toBe('function');
  });

  test('renders MathML through a registry', () => {
    const registry = createExtensionRegistry([katexExtension()]);
    const out = renderMarkdown(
      'A $x^2$.',
      false,
      null,
      undefined,
      undefined,
      registry,
    );
    expect(out).toContain('<msup><mi>x</mi><mn>2</mn></msup>');
  });

  test('a formula that does not parse stays text and warns through ctx.warn', () => {
    const registry = createExtensionRegistry([katexExtension()]);
    const out = renderMarkdown(
      'A $\\frac{$.',
      false,
      null,
      undefined,
      undefined,
      registry,
    );
    expect(out).not.toContain('<math');
    expect(registry.warnings.join('\n')).toMatch(
      /extension "katex": could not render/,
    );
  });

  test('an onError from the host replaces ctx.warn', () => {
    const seen: string[] = [];
    const registry = createExtensionRegistry([
      katexExtension({ onError: (_message, tex) => seen.push(tex) }),
    ]);
    renderMarkdown('A $\\frac{$.', false, null, undefined, undefined, registry);
    expect(seen).toHaveLength(1);
    expect(registry.warnings).toEqual([]);
  });
});
