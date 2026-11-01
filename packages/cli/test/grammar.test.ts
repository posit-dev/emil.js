import { mkdtempSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from '@emiljs/core';
import { describe, expect, it } from 'vitest';
import { shikiSetting } from '../src/highlight.js';
import {
  addGrammars,
  fetchGrammars,
  frontmatterFor,
  listGrammars,
  parseCatalogSource,
} from '../src/grammar.js';

const CATALOG = `/** generated */

export const grammars = [
  {
    aliases: [
      'jl',
    ],
    displayName: 'Julia',
    embedded: [
      'cpp',
      'python',
    ],
    license: 'MIT',
    licenseUrl: 'https://licenses.test/julia',
    name: 'julia',
    source: 'https://example.test/julia\\'s',
  },
  { displayName: 'C++', name: 'cpp' },
  { displayName: 'Python', name: 'python', aliases: ['py'] },
  {
    displayName: 'Zig',
    license: 'MIT',
    licenseUrl: 'https://licenses.test/zig',
    name: 'zig',
  },
]

export const injections = [
  { name: 'ignored' },
]
`;

/** A fake `fetch` serving the catalog, grammars and licenses; records each URL. */
function fakeFetch() {
  const calls: string[] = [];
  const fn = (async (url: string) => {
    calls.push(url);
    const body = url.endsWith('/index.js')
      ? CATALOG
      : url.includes('/grammars/')
        ? JSON.stringify({ name: url.split('/').pop()!.replace('.json', '') })
        : url.startsWith('https://licenses.test/')
          ? 'MIT License text'
          : undefined;
    if (body === undefined) {
      return new Response('', { status: 404, statusText: 'Not Found' });
    }
    return new Response(body);
  }) as unknown as typeof fetch;
  return { fn, calls };
}

const tmp = () => mkdtempSync(join(tmpdir(), 'emiljs-grammar-'));

describe('parseCatalogSource', () => {
  it('reads the JS literal without evaluating it', () => {
    const entries = parseCatalogSource(CATALOG);
    expect(entries.map((e) => e.name)).toEqual([
      'julia',
      'cpp',
      'python',
      'zig',
    ]);
    expect(entries[0]).toMatchObject({
      aliases: ['jl'],
      embedded: ['cpp', 'python'],
      license: 'MIT',
      source: "https://example.test/julia's",
    });
  });
});

describe('addGrammars', () => {
  it('downloads the grammar, its license and a lock file, and prints the frontmatter', async () => {
    const dir = tmp();
    const { fn } = fakeFetch();
    const res = await addGrammars(['zig'], { dir, fetch: fn });
    expect(JSON.parse(readFileSync(join(dir, 'zig.json'), 'utf8')).name).toBe(
      'zig',
    );
    expect(readFileSync(join(dir, 'zig.LICENSE'), 'utf8')).toContain(
      'MIT License text',
    );
    const lock = JSON.parse(
      readFileSync(join(dir, 'grammars.lock.json'), 'utf8'),
    );
    expect(lock['tm-grammars']).toMatch(/^\d+\.\d+\.\d+$/);
    expect(lock.grammars.zig.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(res.written).toHaveLength(3);
    expect(res.lines).toContain('extensions:');
    expect(res.lines).toContain('      langs:');
    expect(res.lines).toContain(`        - ${dir}/zig.json`);
  });

  it('also downloads embedded languages, and resolves aliases', async () => {
    const dir = tmp();
    const res = await addGrammars(['jl'], { dir, fetch: fakeFetch().fn });
    for (const name of ['julia', 'cpp', 'python']) {
      expect(existsSync(join(dir, `${name}.json`))).toBe(true);
    }
    expect(res.lines.join('\n')).toContain('aliases: [jl]');
  });

  it('skips embedded languages the Quarto build already has, and prints the Quarto form', async () => {
    const dir = tmp();
    const res = await addGrammars(['julia'], {
      dir,
      fetch: fakeFetch().fn,
      target: 'quarto',
    });
    expect(existsSync(join(dir, 'cpp.json'))).toBe(true);
    expect(existsSync(join(dir, 'python.json'))).toBe(false);
    expect(res.lines).toContain('    extensions:');
    expect(res.lines).toContain('          langs:');
  });

  it('reports unknown names and falls back when a license cannot be fetched', async () => {
    const dir = tmp();
    const { fn } = fakeFetch();
    const failing = ((url: string) =>
      url.startsWith('https://licenses.test/')
        ? Promise.resolve(new Response('', { status: 500 }))
        : fn(url)) as typeof fetch;
    const res = await addGrammars(['zig', 'nope'], { dir, fetch: failing });
    expect(res.lines.join('\n')).toContain('Not in tm-grammars: nope');
    expect(readFileSync(join(dir, 'zig.LICENSE'), 'utf8')).toContain(
      'https://licenses.test/zig',
    );
  });

  it('reuses the release a lock file records', async () => {
    const dir = tmp();
    writeFileSync(
      join(dir, 'grammars.lock.json'),
      JSON.stringify({ 'tm-grammars': '1.0.0', grammars: {} }),
    );
    const { fn, calls } = fakeFetch();
    await addGrammars(['zig'], { dir, fetch: fn });
    expect(
      calls.every(
        (c) => !c.startsWith('https://unpkg') || c.includes('@1.0.0'),
      ),
    ).toBe(true);
  });
});

describe('the frontmatter grammar prints', () => {
  it('parses back to the shiki entry, in both targets', () => {
    const entries = [
      { name: 'zig', aliases: ['zg'], license: 'MIT' },
      { name: 'frob', license: 'MIT' },
    ] as Parameters<typeof frontmatterFor>[0];
    const plain = frontmatterFor(entries, 'grammars', 'emiljs');
    expect(
      shikiSetting(
        parse(`---\n${plain.join('\n')}\n---\n\n# x\n`).frontmatter.extensions,
      ).options.langs,
    ).toEqual([
      { path: 'grammars/zig.json', aliases: ['zg'] },
      'grammars/frob.json',
    ]);
    const quarto = frontmatterFor(entries, 'grammars', 'quarto');
    expect(quarto.slice(0, 2)).toEqual(['format:', '  emiljs:']);
    expect(quarto[2]).toBe('    extensions:');
  });
});

describe('fetchGrammars', () => {
  it('downloads only the fence languages the target lacks', async () => {
    const root = tmp();
    const deck = join(root, 'deck.md');
    writeFileSync(
      deck,
      '# A\n\n```zig\nconst x = 1;\n```\n\n```python\n1\n```\n\n```text\nx\n```\n',
    );
    const res = await fetchGrammars(deck, {
      dir: 'grammars',
      fetch: fakeFetch().fn,
      target: 'quarto',
    });
    expect(existsSync(join(root, 'grammars', 'zig.json'))).toBe(true);
    expect(existsSync(join(root, 'grammars', 'python.json'))).toBe(false);
    expect(res.lines).toContain('            - grammars/zig.json');
  });

  it('does nothing when no fence needs a grammar', async () => {
    const root = tmp();
    const deck = join(root, 'deck.md');
    writeFileSync(deck, '```python\n1\n```\n');
    const { fn } = fakeFetch();
    const res = await fetchGrammars(deck, {
      dir: 'grammars',
      fetch: fn,
      target: 'quarto',
    });
    expect(res.written).toEqual([]);
  });
});

describe('listGrammars', () => {
  it('searches names, display names and aliases', async () => {
    const { fn } = fakeFetch();
    expect(await listGrammars('jl', { fetch: fn })).toEqual(['julia (jl)']);
    expect(await listGrammars(undefined, { fetch: fn })).toHaveLength(4);
  });
});
