import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createCli } from '../src/cli.js';
import {
  addExtension,
  archiveFiles,
  EXTENSIONS_LOCK_FILE,
  parseSpec,
  readTar,
} from '../src/add.js';
import { ExtensionInstallError } from '../src/errors.js';
import { loadExtensions } from '../src/extensions.js';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'emiljs-add-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

interface FakeEntry {
  path: string;
  body?: string;
  /** tar type flag; `0` file (default), `5` directory, `2` symlink. */
  type?: string;
}

function header(path: string, size: number, type: string): Buffer {
  const h = Buffer.alloc(512);
  h.write(path, 0, 100, 'utf8');
  h.write('0000644\0', 100);
  h.write('0000000\0', 108);
  h.write('0000000\0', 116);
  h.write(`${size.toString(8).padStart(11, '0')}\0`, 124);
  h.write('00000000000\0', 136);
  h.write('        ', 148);
  h.write(type, 156);
  h.write('ustar\0', 257);
  h.write('00', 263);
  let sum = 0;
  for (const b of h) sum += b;
  h.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
  return h;
}

function block(path: string, body: Buffer, type: string): Buffer {
  const pad = Buffer.alloc((512 - (body.length % 512)) % 512);
  return Buffer.concat([header(path, body.length, type), body, pad]);
}

/** A gzipped tar the way GitHub builds one: a pax global header with the commit, then a top-level folder. */
function archive(entries: FakeEntry[], commit = 'a'.repeat(40)): Buffer {
  const record = (key: string, value: string): string => {
    const rest = ` ${key}=${value}\n`;
    let len = rest.length + 1;
    while (`${len}${rest}`.length !== len) len = `${len}${rest}`.length;
    return `${len}${rest}`;
  };
  const parts = [
    block('pax_global_header', Buffer.from(record('comment', commit)), 'g'),
    ...entries.map((e) =>
      block(e.path, Buffer.from(e.body ?? ''), e.type ?? '0'),
    ),
    Buffer.alloc(1024),
  ];
  return gzipSync(Buffer.concat(parts));
}

const goodEntries: FakeEntry[] = [
  { path: 'callouts-v1/', type: '5' },
  {
    path: 'callouts-v1/index.js',
    body: "export default { name: 'callouts', apiVersion: 1, vocabulary: { classes: ['callout'] } };",
  },
  { path: 'callouts-v1/style.css', body: '.callout { color: red; }' },
  { path: 'callouts-v1/template.md', body: '---\n---\n' },
];

function serving(body: Buffer, status = 200) {
  const urls: string[] = [];
  const fetch = (async (url: string) => {
    urls.push(url);
    return new Response(status === 200 ? new Uint8Array(body) : null, {
      status,
    });
  }) as unknown as typeof globalThis.fetch;
  return { fetch, urls };
}

const here = () => join(dir, 'emiljs-extensions');

describe('parseSpec', () => {
  test('org/name, with and without a ref', () => {
    expect(parseSpec('acme/callouts@v1.2.0')).toEqual({
      org: 'acme',
      repo: 'callouts',
      ref: 'v1.2.0',
    });
    expect(parseSpec('acme/callouts')).toEqual({
      org: 'acme',
      repo: 'callouts',
      ref: 'HEAD',
    });
    expect(parseSpec('acme/emiljs.charts@release/1')).toMatchObject({
      repo: 'emiljs.charts',
      ref: 'release/1',
    });
  });

  test.each(['callouts', 'a/b/c', '', 'acme/', '../x', 'acme/x@../y'])(
    'refuses %j',
    (spec) => {
      expect(() => parseSpec(spec)).toThrow(ExtensionInstallError);
    },
  );
});

describe('readTar and archiveFiles', () => {
  test('reads files, strips the top folder and finds the commit', () => {
    const tar = readTar(
      // `addExtension` gunzips; here the raw tar.
      gunzipSync(archive(goodEntries, 'b'.repeat(40))),
    );
    expect(tar.commit).toBe('b'.repeat(40));
    const files = archiveFiles(tar.entries);
    expect([...files.keys()].sort()).toEqual([
      'index.js',
      'style.css',
      'template.md',
    ]);
  });

  test('drops links and repository metadata, refuses a path that leaves the folder', () => {
    const tar = readTar(
      gunzipSync(
        archive([
          { path: 'r/index.js', body: 'x' },
          { path: 'r/link', type: '2' },
          { path: 'r/.github/workflows/ci.yml', body: 'x' },
          { path: 'r/node_modules/dep/index.js', body: 'x' },
        ]),
      ),
    );
    expect([...archiveFiles(tar.entries).keys()]).toEqual(['index.js']);

    const bad = readTar(
      gunzipSync(archive([{ path: 'r/../../evil.js', body: 'x' }])),
    );
    expect(() => archiveFiles(bad.entries)).toThrow(/unsafe path/);
  });
});

describe('emiljs add', () => {
  test('installs the folder, records the commit and checksums, and says what to add', async () => {
    const { fetch, urls } = serving(archive(goodEntries, 'c'.repeat(40)));
    const result = await addExtension('acme/callouts-v1@v1.0.0', {
      dir: here(),
      fetch,
      as: 'callouts',
    });
    expect(urls).toEqual([
      'https://codeload.github.com/acme/callouts-v1/tar.gz/v1.0.0',
    ]);
    expect(readdirSync(join(here(), 'callouts')).sort()).toEqual([
      'index.js',
      'style.css',
      'template.md',
    ]);
    expect(readFileSync(join(here(), 'callouts', 'style.css'), 'utf8')).toBe(
      '.callout { color: red; }',
    );
    const lock = JSON.parse(
      readFileSync(join(here(), EXTENSIONS_LOCK_FILE), 'utf8'),
    );
    expect(lock.callouts).toMatchObject({
      source: 'github:acme/callouts-v1',
      ref: 'v1.0.0',
      commit: 'c'.repeat(40),
    });
    expect(lock.callouts.files['style.css']).toMatch(/^[0-9a-f]{64}$/);
    expect(result.name).toBe('callouts');
    expect(result.lines.join('\n')).toContain('commit ccccccc');
    expect(result.lines.join('\n')).toContain('- callouts');
    expect(result.lines.join('\n')).toContain('read ');
    // Nothing is left half installed.
    expect(readdirSync(here()).sort()).toEqual([
      'callouts',
      EXTENSIONS_LOCK_FILE,
    ]);
  });

  test('what it installs is found by a bare name in extensions:', async () => {
    const { fetch } = serving(archive(goodEntries));
    await addExtension('acme/callouts-v1', {
      dir: here(),
      fetch,
      as: 'callouts',
    });
    const { registry } = await loadExtensions({
      entries: ['callouts'],
      deckDir: dir,
      frontmatter: {},
    });
    const entry = registry.report.find((e) => e.name === 'callouts');
    expect(entry).toMatchObject({
      source: 'emiljs-extensions/callouts',
      classes: ['callout'],
      hasTemplates: true,
    });
    expect(entry!.cssBytes).toBeGreaterThan(0);
  });

  test('the folder name comes from the repository, lower cased, and --as overrides it', async () => {
    const { fetch } = serving(archive(goodEntries));
    const result = await addExtension('acme/My_Charts.js', {
      dir: here(),
      fetch,
    });
    expect(result.name).toBe('my-charts-js');
    expect(existsSync(join(here(), 'my-charts-js', 'index.js'))).toBe(true);
  });

  test('refuses a name that cannot be an extension name, and a built-in one', async () => {
    const { fetch, urls } = serving(archive(goodEntries));
    await expect(
      addExtension('acme/1st', { dir: here(), fetch }),
    ).rejects.toThrow(/--as <name>/);
    await expect(
      addExtension('acme/graphviz', { dir: here(), fetch }),
    ).rejects.toThrow(/built-in extension name/);
    // Both fail before any download.
    expect(urls).toEqual([]);
  });

  test('an archive with no index.js is not installed', async () => {
    const { fetch } = serving(archive([{ path: 'r/readme.md', body: 'hi' }]));
    await expect(
      addExtension('acme/thing', { dir: here(), fetch }),
    ).rejects.toThrow(/no index\.js at its root/);
    expect(existsSync(here())).toBe(false);
  });

  test('a path that leaves the folder installs nothing', async () => {
    const { fetch } = serving(
      archive([
        { path: 'r/index.js', body: 'x' },
        { path: 'r/../../evil.js', body: 'x' },
      ]),
    );
    await expect(
      addExtension('acme/thing', { dir: here(), fetch }),
    ).rejects.toThrow(/unsafe path/);
    expect(existsSync(here())).toBe(false);
    expect(existsSync(join(dir, 'evil.js'))).toBe(false);
  });

  test('a missing repository or tag, and a failed download, say so', async () => {
    await expect(
      addExtension('acme/thing@nope', {
        dir: here(),
        fetch: serving(Buffer.alloc(0), 404).fetch,
      }),
    ).rejects.toThrow(/acme\/thing@nope was not found/);
    await expect(
      addExtension('acme/thing', {
        dir: here(),
        fetch: serving(Buffer.alloc(0), 500).fetch,
      }),
    ).rejects.toThrow(/could not download/);
    await expect(
      addExtension('acme/thing', {
        dir: here(),
        fetch: (async () => {
          throw new Error('offline');
        }) as unknown as typeof globalThis.fetch,
      }),
    ).rejects.toThrow(/offline/);
    await expect(
      addExtension('acme/thing', {
        dir: here(),
        fetch: serving(Buffer.from('not a tarball')).fetch,
      }),
    ).rejects.toThrow(/not a readable archive/);
    expect(existsSync(here())).toBe(false);
  });

  test('an installed extension is only replaced with --force, which also drops files the new one lacks', async () => {
    await addExtension('acme/callouts-v1@v1', {
      dir: here(),
      fetch: serving(archive(goodEntries)).fetch,
      as: 'callouts',
    });
    const next = serving(
      archive([
        {
          path: 'r/index.js',
          body: "export default { name: 'callouts', apiVersion: 1 };",
        },
      ]),
    );
    await expect(
      addExtension('acme/callouts-v1@v2', {
        dir: here(),
        fetch: next.fetch,
        as: 'callouts',
      }),
    ).rejects.toThrow(
      /already installed from github:acme\/callouts-v1@v1; add --force/,
    );
    expect(next.urls).toEqual([]);

    await addExtension('acme/callouts-v1@v2', {
      dir: here(),
      fetch: next.fetch,
      as: 'callouts',
      force: true,
    });
    expect(readdirSync(join(here(), 'callouts'))).toEqual(['index.js']);
    const lock = JSON.parse(
      readFileSync(join(here(), EXTENSIONS_LOCK_FILE), 'utf8'),
    );
    expect(lock.callouts.ref).toBe('v2');
  });

  test('a name taken by another repository is not silently replaced', async () => {
    await addExtension('acme/callouts-v1', {
      dir: here(),
      fetch: serving(archive(goodEntries)).fetch,
      as: 'callouts',
    });
    mkdirSync(join(here(), 'other'), { recursive: true });
    writeFileSync(join(here(), 'other', 'index.js'), 'x');
    await expect(
      addExtension('rival/callouts-v1', {
        dir: here(),
        fetch: serving(archive(goodEntries)).fetch,
        as: 'other',
      }),
    ).rejects.toThrow(/already exists; add --force/);
  });

  test('two extensions share one lock file, sorted by name', async () => {
    await addExtension('acme/zeta', {
      dir: here(),
      fetch: serving(archive(goodEntries)).fetch,
    });
    await addExtension('acme/alpha', {
      dir: here(),
      fetch: serving(archive(goodEntries)).fetch,
    });
    const lock = JSON.parse(
      readFileSync(join(here(), EXTENSIONS_LOCK_FILE), 'utf8'),
    );
    expect(Object.keys(lock)).toEqual(['alpha', 'zeta']);
  });

  test('the command is registered with its options', () => {
    const add = createCli().commands.find((c) => c.name === 'add');
    expect(add?.options.map((o) => o.name)).toEqual(
      expect.arrayContaining(['dir', 'force', 'as']),
    );
  });
});
