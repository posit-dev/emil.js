import { afterEach, expect, test, vi } from 'vitest';
import { createCli } from '../src/cli.js';

test('registers the Stage 1 build and dev commands', () => {
  const names = createCli().commands.map((c) => c.name);
  expect(names).toContain('build');
  expect(names).toContain('dev');
});

test('build has a --no-notes flag that leaves speaker notes out', () => {
  const build = createCli().commands.find((c) => c.name === 'build');
  expect(build?.options.map((o) => o.rawName)).toContain('--no-notes');
});

test('exposes a global --json option', () => {
  const flags = createCli().globalCommand.options.map((o) => o.name);
  expect(flags).toContain('json');
});

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = 0;
});

/** Flush the microtask queue so cac's async action settles before asserting. */
const settle = () => new Promise((r) => setTimeout(r, 0));

test('export --json prints one JSON error object to stderr and exits non-zero', async () => {
  const err = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  const out = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

  // `export` with neither --format nor --og-image fails before any browser.
  createCli().parse(['node', 'emiljs', 'export', 'deck.md', '--json'], {
    run: true,
  });
  await settle();

  expect(out).not.toHaveBeenCalled();
  expect(err).toHaveBeenCalledTimes(1);
  const written = err.mock.calls[0]![0] as string;
  expect(written.endsWith('\n')).toBe(true);
  const payload = JSON.parse(written);
  expect(payload).toMatchObject({
    ok: false,
    command: 'export',
    error: { code: 'MISSING_FORMAT' },
  });
  expect(process.exitCode).toBe(1);
});
