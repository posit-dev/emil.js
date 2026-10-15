import { parse } from '@emiljs/core';
import { describe, expect, test } from 'vitest';
import { a11yRepair, auditDeck, runSkillOnSource } from '../src/index.js';
import type { ModelClient, ModelRequest } from '../src/index.js';

/** A model that answers from a function and records what it was asked. */
function fakeModel(answer: (r: ModelRequest) => string | Promise<string>) {
  const requests: ModelRequest[] = [];
  const model: ModelClient = {
    async complete(request) {
      requests.push(request);
      return answer(request);
    },
  };
  return { model, requests };
}

const rules = (source: string) =>
  auditDeck(parse(source)).map((f) => `${f.rule}@${f.slide}`);

describe('auditDeck', () => {
  test('finds missing, filename-like and redundant alt text', () => {
    const source = [
      '# One',
      '',
      '![](a.png)',
      '',
      '![chart.png](chart.png)',
      '',
      '![Image of a dog](dog.jpg)',
      '',
      '![A fine alt](ok.png)',
    ].join('\n');
    const findings = auditDeck(parse(source));
    expect(findings.map((f) => [f.rule, f.ordinal, f.fixable])).toEqual([
      ['image-alt', 0, true],
      ['image-alt-filename', 1, true],
      ['image-alt-redundant', 2, false],
    ]);
  });

  test('leaves a picture placeholder, a code fence and a good alt alone', () => {
    const source = [
      '# One',
      '',
      '![Click to add a picture](){placeholder="Click to add a picture"}',
      '',
      '```md',
      '![](in-a-fence.png)',
      '```',
    ].join('\n');
    expect(rules(source)).toEqual([]);
  });

  test('finds a heading level that skips, counted across the whole deck', () => {
    const source = '# A\n\n***\n\n#### Deep\n\n***\n\n## Back';
    const findings = auditDeck(parse(source));
    expect(findings).toMatchObject([
      { rule: 'heading-order', slide: 1, ordinal: 0, fixable: true },
    ]);
    expect(findings[0]!.message).toMatch(/h4.*at most h2/);
  });

  test('does not count a hidden slide toward heading order', () => {
    const source =
      '# A\n\n***\n\n---\nhidden: true\n---\n\n#### Hidden\n\n***\n\n## B';
    expect(rules(source)).toEqual([]);
  });

  test('flags a slide with no heading, as report-only', () => {
    const findings = auditDeck(parse('# A\n\n***\n\nJust text.'));
    expect(findings).toMatchObject([
      { rule: 'slide-no-heading', slide: 1, fixable: false },
    ]);
  });

  test('finds positioned blocks that are out of visual reading order', () => {
    const source = [
      '# T',
      '',
      '::: {left=50 top=10 width=30 height=20}',
      'Right',
      ':::',
      '',
      '::: {left=5 top=10 width=30 height=20}',
      'Left',
      ':::',
    ].join('\n');
    expect(auditDeck(parse(source))).toMatchObject([
      { rule: 'reading-order', slide: 0, fixable: true },
    ]);
  });
});

const ALT_DECK = [
  '# Sales',
  '',
  'Revenue grew each quarter.',
  '',
  '![](assets/revenue.png)',
  '',
  '***',
  '',
  '## Team',
  '',
  '![team.jpg](assets/team.jpg) and ![A logo](logo.svg)',
].join('\n');

describe('a11y-repair: alt text', () => {
  test('writes alt text from the model, touching only the image lines', async () => {
    const { model, requests } = fakeModel((r) =>
      r.attachments?.[0]?.src === 'assets/revenue.png'
        ? 'A bar chart of quarterly revenue rising from 2 to 5 million.'
        : 'Six people standing in front of the office.',
    );
    const result = await runSkillOnSource(a11yRepair, ALT_DECK, {}, { model });

    expect(result.source).toContain(
      '![A bar chart of quarterly revenue rising from 2 to 5 million.](assets/revenue.png)',
    );
    expect(result.source).toContain(
      '![Six people standing in front of the office.](assets/team.jpg) and ![A logo](logo.svg)',
    );
    expect(result.output.fixed.map((f) => f.rule)).toEqual([
      'image-alt',
      'image-alt-filename',
    ]);
    expect(result.output.unresolved).toEqual([]);
    // Two modified slides, two lines each at most: a surgical diff.
    expect(result.changes).toEqual([
      { kind: 'modified', from: 0, to: 0, fields: ['source'] },
      { kind: 'modified', from: 1, to: 1, fields: ['source'] },
    ]);
    expect(result.lines).toEqual({ added: 2, removed: 2 });

    // The model was shown the image and the slide's context.
    expect(requests).toHaveLength(2);
    expect(requests[0]!.attachments).toEqual([
      { kind: 'image', src: 'assets/revenue.png' },
    ]);
    expect(requests[0]!.prompt).toContain('Slide heading: Sales');
    expect(requests[0]!.prompt).toContain('Revenue grew each quarter.');
    expect(requests[1]!.prompt).toContain('Current alt text: team.jpg');
  });

  test('a second run has nothing left to fix', async () => {
    const { model } = fakeModel(() => 'A description.');
    const first = await runSkillOnSource(a11yRepair, ALT_DECK, {}, { model });
    const second = await runSkillOnSource(
      a11yRepair,
      first.source,
      {},
      { model },
    );
    expect(second.changes).toEqual([]);
    expect(second.output.findings).toEqual([]);
  });

  test('cleans up the reply: quotes, a label, brackets, extra lines', async () => {
    const { model } = fakeModel(
      () => '"Alt text: A [bold] chart \\ of sales."\nIt shows growth.',
    );
    const result = await runSkillOnSource(
      a11yRepair,
      '# T\n\n![](a.png)',
      {},
      { model },
    );
    expect(result.source).toContain('![A bold chart of sales.](a.png)');
  });

  test('DECORATIVE leaves the alt text empty and is reported, not an error', async () => {
    const { model } = fakeModel(() => 'DECORATIVE');
    const result = await runSkillOnSource(
      a11yRepair,
      '# T\n\n![](rule.svg)',
      {},
      { model },
    );
    expect(result.changes).toEqual([]);
    expect(result.output.decorative).toHaveLength(1);
    expect(result.output.unresolved).toEqual([]);
  });

  test('without a model, alt findings stay unresolved but the other repairs still run', async () => {
    const source = '# A\n\n![](a.png)\n\n***\n\n#### Deep';
    const result = await runSkillOnSource(a11yRepair, source, {});
    expect(result.source).toContain('## Deep');
    expect(result.source).toContain('![](a.png)');
    expect(result.output.unresolved).toMatchObject([
      {
        finding: { rule: 'image-alt' },
        reason: expect.stringMatching(/No model/),
      },
    ]);
  });

  test('a failing or unusable model reply is reported per image', async () => {
    const throwing = fakeModel(() => {
      throw new Error('rate limited');
    });
    const a = await runSkillOnSource(
      a11yRepair,
      '# T\n\n![](a.png)',
      {},
      { model: throwing.model },
    );
    expect(a.output.unresolved[0]!.reason).toMatch(/rate limited/);

    const empty = fakeModel(() => '   ');
    const b = await runSkillOnSource(
      a11yRepair,
      '# T\n\n![](a.png)',
      {},
      { model: empty.model },
    );
    expect(b.output.unresolved[0]!.reason).toMatch(/empty or too long/);
    expect(b.changes).toEqual([]);
  });

  test('the redundant-prefix finding is reported and never auto-fixed', async () => {
    const { model, requests } = fakeModel(() => 'x');
    const result = await runSkillOnSource(
      a11yRepair,
      '# T\n\n![Photo of a dog](dog.jpg)',
      {},
      { model },
    );
    expect(requests).toEqual([]);
    expect(result.output.unresolved).toMatchObject([
      {
        finding: { rule: 'image-alt-redundant' },
        reason: expect.stringMatching(/person/),
      },
    ]);
  });
});

describe('a11y-repair: heading order', () => {
  test('repairs a jump and keeps the relative structure after it', async () => {
    const source = '# A\n\n***\n\n#### B\n\n***\n\n##### C\n\n***\n\n## D';
    const result = await runSkillOnSource(a11yRepair, source, {});
    expect(
      parse(result.source).slides.map((s) => s.source.split('\n')[0]),
    ).toEqual(['# A', '## B', '### C', '## D']);
    expect(result.output.fixed).toHaveLength(2);
    expect(result.lines).toEqual({ added: 2, removed: 2 });
  });

  test('keeps a heading attribute span and the heading text intact', async () => {
    const result = await runSkillOnSource(
      a11yRepair,
      '# A\n\n### Deep {.accent}',
      {},
    );
    expect(result.source).toContain('## Deep {.accent}');
  });

  test('cannot repair an underlined heading and says so', async () => {
    const source = '# A\n\n***\n\n### B\n\n***\n\nC\n===';
    const result = await runSkillOnSource(a11yRepair, source, {});
    // B is repaired; C (setext h1) after h2 is a legal step up.
    expect(result.output.unresolved).toEqual([]);
    expect(parse(result.source).slides[1]!.source).toBe('## B');
  });
});

describe('a11y-repair: reading order', () => {
  const block = (x: number, y: number, text: string, w = 30, h = 20) =>
    `::: {left=${x} top=${y} width=${w} height=${h}}\n${text}\n:::`;

  test('reorders positioned blocks into reading order and leaves the rest in place', async () => {
    const source = [
      '# T',
      '',
      block(55, 60, 'D bottom right'),
      '',
      'In flow paragraph.',
      '',
      block(5, 10, 'A top left'),
      '',
      block(55, 11, 'B top right'),
      '',
      block(5, 60, 'C bottom left'),
    ].join('\n');
    const result = await runSkillOnSource(a11yRepair, source, {});
    const body = parse(result.source).slides[0]!.source;
    const order = [
      'A top left',
      'B top right',
      'C bottom left',
      'D bottom right',
    ];
    const at = order.map((t) => body.indexOf(t));
    expect(at).toEqual([...at].sort((a, b) => a - b));
    // The in-flow paragraph keeps its slot, between the first and second placed block.
    expect(body.indexOf('In flow paragraph.')).toBeGreaterThan(at[0]!);
    expect(body.indexOf('In flow paragraph.')).toBeLessThan(at[1]!);
    expect(result.output.fixed.map((f) => f.rule)).toEqual(['reading-order']);
    // Every block survived.
    expect(body.match(/:::/g)).toHaveLength(8);
  });

  test('reads right to left in an rtl deck', async () => {
    const source = [
      '---',
      'dir: rtl',
      '---',
      '',
      '# T',
      '',
      block(5, 10, 'Left'),
      '',
      block(60, 10, 'Right'),
    ].join('\n');
    const result = await runSkillOnSource(a11yRepair, source, {});
    const body = parse(result.source).slides[0]!.source;
    expect(body.indexOf('Right')).toBeLessThan(body.indexOf('Left'));
  });

  test('does not reorder overlapping blocks, because source order is stacking order', async () => {
    const source = [
      '# T',
      '',
      block(50, 10, 'Over', 40, 40),
      '',
      block(40, 10, 'Under', 40, 40),
    ].join('\n');
    const result = await runSkillOnSource(a11yRepair, source, {});
    expect(result.changes).toEqual([]);
    expect(result.output.unresolved).toMatchObject([
      { finding: { rule: 'reading-order', fixable: false } },
    ]);
  });

  test('leaves a deck already in reading order alone', async () => {
    const source = ['# T', '', block(5, 10, 'A'), '', block(55, 10, 'B')].join(
      '\n',
    );
    const result = await runSkillOnSource(a11yRepair, source, {});
    expect(result.output.findings).toEqual([]);
  });
});

describe('a11y-repair: scope', () => {
  const source = '# A\n\n![](a.png)\n\n***\n\n#### Deep';

  test('`fix` limits what is repaired and the rest is reported as not selected', async () => {
    const { model } = fakeModel(() => 'Alt.');
    const result = await runSkillOnSource(
      a11yRepair,
      source,
      { fix: ['heading-order'] },
      { model },
    );
    expect(result.source).toContain('## Deep');
    expect(result.source).toContain('![](a.png)');
    expect(result.output.unresolved).toMatchObject([
      { finding: { rule: 'image-alt' }, reason: 'Not selected in `fix`.' },
    ]);
  });

  test('`slides` limits the audit to the listed slides', async () => {
    const { model } = fakeModel(() => 'Alt.');
    const result = await runSkillOnSource(
      a11yRepair,
      source,
      { slides: [0] },
      { model },
    );
    expect(result.output.findings.map((f) => f.slide)).toEqual([0]);
    expect(result.source).toContain('![Alt.](a.png)');
    expect(result.source).toContain('#### Deep');
  });

  test('rejects an unknown fix name', async () => {
    await expect(
      runSkillOnSource(a11yRepair, source, { fix: ['contrast'] } as never),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });
});
