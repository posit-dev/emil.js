import { parse } from '@emiljs/core';
import { describe, expect, test } from 'vitest';
import { diffDecks, diffStats, lineDiff } from '../src/index.js';

const deck = (...slides: string[]) => parse(slides.join('\n\n***\n\n'));

describe('diffDecks', () => {
  test('identical decks have no changes', () => {
    const d = deck('# A', '# B');
    expect(diffDecks(d, parse('# A\n\n***\n\n# B'))).toEqual([]);
  });

  test('moving one slide reports one move, not a shift of the rest', () => {
    const before = deck('# A', '# B', '# C', '# D');
    const after = deck('# D', '# A', '# B', '# C');
    expect(diffDecks(before, after)).toEqual([
      { kind: 'moved', from: 3, to: 0 },
    ]);
  });

  test('an inserted slide is added and nothing else is reported', () => {
    const before = deck('# A', '# B');
    const after = deck('# A', '# X', '# B');
    expect(diffDecks(before, after)).toEqual([{ kind: 'added', index: 1 }]);
  });

  test('a deleted slide is removed', () => {
    expect(diffDecks(deck('# A', '# B', '# C'), deck('# A', '# C'))).toEqual([
      { kind: 'removed', index: 1 },
    ]);
  });

  test('an edited slide at the same position is modified', () => {
    expect(diffDecks(deck('# A', '# B'), deck('# A', '# B changed'))).toEqual([
      { kind: 'modified', from: 1, to: 1, fields: ['source'] },
    ]);
  });

  test('duplicate slides pair up in order, and one move is reported', () => {
    const before = deck('# A', '# A', '# B');
    const after = deck('# A', '# B', '# A');
    // The second `# A` is the one that moved past `# B`.
    expect(diffDecks(before, after)).toEqual([
      { kind: 'moved', from: 1, to: 2 },
    ]);
  });

  test('a document frontmatter change is reported', () => {
    const before = parse('---\ntitle: One\n---\n\n# A');
    const after = parse('---\ntitle: Two\n---\n\n# A');
    expect(diffDecks(before, after)).toEqual([{ kind: 'document' }]);
  });
});

describe('lineDiff', () => {
  test('marks added, removed and unchanged lines', () => {
    expect(lineDiff('a\nb\nc', 'a\nx\nc')).toEqual([
      { op: ' ', text: 'a' },
      { op: '-', text: 'b' },
      { op: '+', text: 'x' },
      { op: ' ', text: 'c' },
    ]);
  });

  test('stats count only changed lines', () => {
    expect(diffStats(lineDiff('a\nb\nc\nd', 'a\nc\nd\ne'))).toEqual({
      added: 1,
      removed: 1,
    });
  });

  test('identical text has no changes', () => {
    expect(diffStats(lineDiff('a\nb', 'a\nb'))).toEqual({
      added: 0,
      removed: 0,
    });
  });
});
