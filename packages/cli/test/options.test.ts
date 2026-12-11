import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createCli } from '../src/cli.js';
import { rawFlagValues, restoreStrings } from '../src/options.js';

describe('rawFlagValues', () => {
  test('reads "--flag value" and "--flag=value" exactly as typed', () => {
    expect(rawFlagValues(['--v', '1.10'], 'v')).toEqual(['1.10']);
    expect(rawFlagValues(['--v=007'], 'v')).toEqual(['007']);
  });

  test('returns every value of a repeated flag, in order', () => {
    expect(rawFlagValues(['--t', 'a', '--t=b'], 't')).toEqual(['a', 'b']);
  });

  test('ignores a valueless flag, other flags, and anything after "--"', () => {
    expect(rawFlagValues(['--v', '--w', '1'], 'v')).toEqual([]);
    expect(rawFlagValues(['--vv', '1'], 'v')).toEqual([]);
    expect(rawFlagValues(['--', '--v', '1'], 'v')).toEqual([]);
  });
});

describe('restoreStrings', () => {
  test('replaces a coerced number with the typed text', () => {
    const o = { grammarsVersion: 1.1 as unknown };
    restoreStrings(o, ['--grammars-version', '1.10'], ['grammars-version']);
    expect(o.grammarsVersion).toBe('1.10');
  });

  test('takes the last value of a repeated flag unless it is multiple', () => {
    const a = { out: ['x', 'y'] as unknown };
    restoreStrings(a, ['--out', 'x', '--out', 'y'], ['out']);
    expect(a.out).toBe('y');
    const b = { theme: ['x', 'y'] as unknown };
    restoreStrings(
      b,
      ['--theme', 'x', '--theme', 'y'],
      [{ flag: 'theme', multiple: true }],
    );
    expect(b.theme).toEqual(['x', 'y']);
  });

  test('leaves unset and bare-flag options alone', () => {
    const o: Record<string, unknown> = { ogImage: true };
    restoreStrings(o, ['--og-image', '--title', '1'], ['og-image', 'title']);
    expect(o).toEqual({ ogImage: true });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = 0;
});

test('"new deck --title 1.10" keeps the title as typed', async () => {
  vi.spyOn(process.stdout, 'write').mockReturnValue(true);
  vi.spyOn(console, 'log').mockReturnValue();
  const dir = join(mkdtempSync(join(tmpdir(), 'emiljs-opts-')), 'deck');
  createCli().parse(['node', 'emiljs', 'new', 'deck', dir, '--title', '1.10'], {
    run: true,
  });
  await new Promise((r) => setTimeout(r, 50));
  const md = readdirSync(dir).find((f) => f.endsWith('.md'))!;
  expect(readFileSync(join(dir, md), 'utf8')).toContain('title: "1.10"');
});
