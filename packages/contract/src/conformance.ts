/**
 * The shared conformance oracle. A renderer passes a `render(source, mode) =>
 * html` function; this registers Vitest suites that drive every fixture through
 * it and assert the emitted DOM matches the contract (DESIGN 5.5). Both
 * `@emiljs/core` and (later) `@emiljs/react` call this so they are provably
 * behavior-compatible.
 *
 * Vitest is a peer dependency: this is a test-time helper meant to be called
 * from a consumer's test file.
 */
import { parseFragment } from 'parse5';
import type { DefaultTreeAdapterMap } from 'parse5';
import { describe, expect, test } from 'vitest';
import { loadFixtures, type Fixture } from './fixtures.js';
import { normalize } from './normalizer.js';
import type { Mode } from './types.js';

export type Renderer = (source: string, mode: Mode) => string;

export interface ConformanceOptions {
  /** Restrict to a subset of fixtures; defaults to all shipped fixtures. */
  fixtures?: Fixture[];
  /**
   * Names of the extensions the renderer supplies to every render. A fixture
   * that `requires` an extension not listed here is skipped, so a renderer
   * without extension support (React, for now) still passes the rest.
   */
  extensions?: string[];
}

const MODES: Mode[] = ['scroll', 'deck', 'print'];

// Framework runtime attributes that must never appear in the static contract
// DOM (SPEC A9). Prefix markers are checked with startsWith.
const FORBIDDEN_ATTR_PREFIXES = ['data-v-', 'ng-', 'v-', 'x-'];
const FORBIDDEN_ATTRS = new Set(['data-reactroot', 'data-svelte-h']);

type Element = DefaultTreeAdapterMap['element'];
type Node = DefaultTreeAdapterMap['node'];

function isElement(node: Node): node is Element {
  return 'tagName' in node;
}

function childElements(node: Node): Element[] {
  if (!('childNodes' in node)) return [];
  return node.childNodes.filter(isElement);
}

function walk(node: Node, visit: (el: Element) => void): void {
  for (const child of childElements(node)) {
    visit(child);
    walk(child, visit);
  }
}

function classList(el: Element): string[] {
  const cls = el.attrs.find((a) => a.name === 'class')?.value ?? '';
  return cls.split(/\s+/).filter(Boolean);
}

function attr(el: Element, name: string): string | undefined {
  return el.attrs.find((a) => a.name === name)?.value;
}

/** Assert the contract's universal structural + accessibility + negative rules. */
export function assertContractStructure(html: string, fixture: Fixture): void {
  const root = parseFragment(html);
  const topElements = childElements(root);

  // A1: exactly one .emiljs container as the root element.
  const containers = topElements.filter((el) =>
    classList(el).includes('emiljs'),
  );
  expect(containers, 'exactly one .emiljs container').toHaveLength(1);
  const container = containers[0]!;

  // A2: container carries data-mode / lang / dir.
  for (const name of ['data-mode', 'lang', 'dir']) {
    expect(attr(container, name), `container missing ${name}`).toBeDefined();
  }

  const containerChildren = childElements(container);

  // A7: first child is the visually-hidden live region.
  const live = containerChildren[0];
  expect(
    live && classList(live).includes('emiljs-live'),
    'live region first',
  ).toBe(true);
  expect(attr(live!, 'aria-live'), 'live region aria-live').toBe('polite');

  // A1 (negative, A9): container children are only the live region and slides;
  // no intermediate wrappers.
  const slides = containerChildren.slice(1);
  for (const el of slides) {
    expect(
      el.tagName === 'section' && classList(el).includes('slide'),
      'only section.slide children after the live region (no wrapper soup)',
    ).toBe(true);
  }

  // A6 + A7: each slide has a stable positional id and a labeled region.
  const expectedCount = fixture.schemaResults.slides.length;
  expect(slides, 'slide count matches fixture').toHaveLength(expectedCount);
  slides.forEach((slide, i) => {
    expect(attr(slide, 'id'), `slide ${i + 1} id`).toBe(`s${i + 1}`);
    expect(attr(slide, 'aria-roledescription')).toBe('slide');
    expect(attr(slide, 'aria-label')).toBe(
      `Slide ${i + 1} of ${expectedCount}`,
    );
  });

  // A9 (negative): no framework runtime attributes anywhere.
  walk(container, (el) => {
    for (const { name } of el.attrs) {
      expect(FORBIDDEN_ATTRS.has(name), `forbidden attr ${name}`).toBe(false);
      for (const prefix of FORBIDDEN_ATTR_PREFIXES) {
        expect(name.startsWith(prefix), `forbidden attr ${name}`).toBe(false);
      }
    }
  });
}

/** Register the conformance suites for a renderer. Call inside a test file. */
export function runConformance(
  render: Renderer,
  options: ConformanceOptions = {},
): void {
  const supplied = new Set(options.extensions ?? []);
  const all = options.fixtures ?? loadFixtures();
  const missing = (f: Fixture): string[] =>
    (f.requires?.extensions ?? []).filter((name) => !supplied.has(name));

  describe('contract conformance', () => {
    for (const fixture of all) {
      const absent = missing(fixture);
      if (absent.length) {
        // Reported as skipped (not silently dropped), so a renderer that forgot
        // to supply an extension shows up in the test summary.
        describe.skip(`${fixture.name} (needs extension ${absent.join(', ')})`, () => {
          test('skipped', () => {});
        });
        continue;
      }
      describe(fixture.name, () => {
        for (const mode of MODES) {
          test(`${mode} DOM matches`, () => {
            expect(normalize(render(fixture.input, mode))).toBe(
              normalize(fixture.expected[mode]),
            );
          });
        }

        test('structural + a11y + negative assertions', () => {
          assertContractStructure(render(fixture.input, 'scroll'), fixture);
        });
      });
    }
  });
}
