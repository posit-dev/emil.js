import { describe, expect, test } from 'vitest';
import { classifyLines } from '../src/sourceHighlight.js';

describe('classifyLines', () => {
  test('marks separators and the YAML chunk after one', () => {
    const src = '# One\n\n***\n\n---\nvariant: title\n---\n\n# Two\n';
    expect(classifyLines(src)).toEqual([
      'text',
      'text',
      'separator',
      'text',
      'yaml-fence',
      'yaml',
      'yaml-fence',
      'text',
      'text',
      'text',
    ]);
  });

  test('marks the deck frontmatter at the very start', () => {
    expect(classifyLines('---\ntitle: x\n---\n# A\n')).toEqual([
      'yaml-fence',
      'yaml',
      'yaml-fence',
      'text',
      'text',
    ]);
  });

  test('a --- rule mid-slide is plain text', () => {
    expect(classifyLines('# A\n\n---\n\ntext\n---\n')).toEqual([
      'text',
      'text',
      'text',
      'text',
      'text',
      'text',
      'text',
    ]);
  });

  test('an unclosed --- at a slide start is plain text', () => {
    expect(classifyLines('***\n---\nfoo\n***\n')).toEqual([
      'separator',
      'text',
      'text',
      'separator',
      'text',
    ]);
  });

  test('*** inside fenced code is plain text', () => {
    expect(classifyLines('```\n***\n```\n')).toEqual([
      'text',
      'text',
      'text',
      'text',
    ]);
  });
});
