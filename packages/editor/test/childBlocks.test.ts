import { describe, expect, test } from 'vitest';
import { blockAnchors } from '@emiljs/core';
import {
  insertIntoChild,
  readChildAttrs,
  setChildAttrs,
  setChildWidths,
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

describe('insertIntoChild (issue #369)', () => {
  const block = blockAnchors(COLUMNS)[0]!;
  const [left, right] = structuralChildren(COLUMNS, block);

  test('appends a block before the child closing fence', () => {
    expect(insertIntoChild(COLUMNS, block, left!, 'More')).toBe(
      ':::: {.columns}\n::: {.column}\nLeft\n\nMore\n:::\n\n::: {.column width=60}\nRight\n:::\n::::\n',
    );
  });

  test('targets the chosen child only', () => {
    const next = insertIntoChild(COLUMNS, block, right!, 'More');
    expect(next).toContain('Right\n\nMore\n:::\n::::');
    expect(next).toContain('Left\n:::\n');
  });

  test('lengthens the child and wrapper fences for a nested fence', () => {
    const nested = '::::: {.columns}\n:::: {.column}\nA\n::::\n:::::';
    const next = insertIntoChild(COLUMNS, block, left!, nested);
    expect(next.split('\n')[0]).toBe(':::::::' + ' {.columns}');
    expect(next).toContain('\n:::::: {.column}\nLeft');
    const reparsed = blockAnchors(next);
    expect(reparsed).toHaveLength(1);
    expect(structuralChildren(next, reparsed[0]!)).toHaveLength(2);
  });
});

describe('setChildWidths (issue #249)', () => {
  test('sets and adds width on the given children, touching only their fence lines', () => {
    const block = blockAnchors(COLUMNS)[0]!;
    const next = setChildWidths(
      COLUMNS,
      block,
      new Map([
        [0, 33.333],
        [1, 66.667],
      ]),
    );
    expect(next).toBe(
      ':::: {.columns}\n::: {.column width=33.33}\nLeft\n:::\n\n::: {.column width=66.67}\nRight\n:::\n::::\n',
    );
  });

  test('leaves a non-structural div alone', () => {
    const src = '::: {.panes}\nOne\n:::\n';
    expect(setChildWidths(src, blockAnchors(src)[0]!, new Map([[0, 50]]))).toBe(
      src,
    );
  });
});
