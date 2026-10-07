import { describe, expect, test } from 'vitest';
import { blockAnchors } from '@emiljs/core';
import {
  readChildAttrs,
  setChildAttrs,
  structuralChildClass,
  structuralChildren,
} from '../src/childBlocks.js';

const COLUMNS =
  ':::: {.columns}\n::: {.column}\nLeft\n:::\n\n::: {.column width=60}\nRight\n:::\n::::\n';

describe('structuralChildren (issue #248)', () => {
  test('a .columns wrapper exposes each .column as its own range', () => {
    const block = blockAnchors(COLUMNS)[0]!;
    expect(structuralChildClass(COLUMNS, block)).toBe('column');
    const kids = structuralChildren(COLUMNS, block);
    const lines = COLUMNS.split('\n');
    expect(
      kids.map((k) => lines.slice(k.startLine, k.endLine).join('\n')),
    ).toEqual(['::: {.column}\nLeft', '::: {.column width=60}\nRight']);
  });

  test('a .rows wrapper expects .row children', () => {
    const src = ':::: {.rows}\n::: {.row}\nTop\n:::\n::::\n';
    expect(structuralChildClass(src, blockAnchors(src)[0]!)).toBe('row');
  });

  test('a non-structural fenced div exposes no children', () => {
    const src = '::: {.panes}\nOne\n\nTwo\n:::\n';
    const block = blockAnchors(src)[0]!;
    expect(structuralChildClass(src, block)).toBeNull();
    expect(structuralChildren(src, block)).toEqual([]);
  });

  test('a plain paragraph exposes no children', () => {
    const src = 'Just text\n';
    expect(structuralChildren(src, blockAnchors(src)[0]!)).toEqual([]);
  });
});

describe('readChildAttrs / setChildAttrs', () => {
  const block = blockAnchors(COLUMNS)[0]!;
  const [left, right] = structuralChildren(COLUMNS, block) as [
    ReturnType<typeof structuralChildren>[number],
    ReturnType<typeof structuralChildren>[number],
  ];

  test('reads the attribute block text', () => {
    expect(readChildAttrs(COLUMNS, left)).toBe('.column');
    expect(readChildAttrs(COLUMNS, right)).toBe('.column width=60');
  });

  test('rewrites only that child opening line', () => {
    const next = setChildAttrs(
      COLUMNS,
      right,
      '.column width=40 .accent',
      'column',
    );
    expect(next).toBe(
      COLUMNS.replace('{.column width=60}', '{.column width=40 .accent}'),
    );
  });

  test('keeps the structural class when the edit drops it', () => {
    const next = setChildAttrs(COLUMNS, left, 'width=30', 'column');
    expect(next).toContain('::: {.column width=30}\nLeft');
  });

  test('an empty edit leaves just the structural class', () => {
    const next = setChildAttrs(COLUMNS, right, '', 'column');
    expect(next).toContain('::: {.column}\nRight');
  });
});
