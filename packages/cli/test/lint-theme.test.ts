import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createCli } from '../src/cli.js';
import {
  countFindings,
  failsLint,
  formatFindings,
  lintThemeCss,
  themeLintWarnings,
} from '../src/commands/lint-theme.js';

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = 0;
});

const GOOD = `
.emiljs {
  color-scheme: light;
  --emiljs-bg: #fff7ed;
  --emiljs-fg: #431407;
  --emiljs-muted: #7c4a2d;
}
@media (prefers-contrast: more) {
  .emiljs { --emiljs-muted: var(--emiljs-fg); }
}
`;
const TYPO = '.emiljs { color-scheme: light; --emiljs-acent: red; }';
const WARN = `.emiljs { color-scheme: light; }
.emiljs .emiljs-surface { padding: 5%; }`;

function tmpFile(name: string, css: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'emiljs-lint-'));
  const file = join(dir, name);
  writeFileSync(file, css);
  return file;
}

describe('lintThemeCss', () => {
  test('a theme that only overrides a few tokens is checked against the defaults', () => {
    expect(lintThemeCss(GOOD).filter((f) => f.severity !== 'info')).toEqual([]);
    // fg is set to a near-bg color; the default bg and code-bg come from base.
    const low = lintThemeCss(
      '.emiljs { color-scheme: light; --emiljs-fg: #eeeeee; }',
    );
    expect(low.some((f) => f.rule === 'contrast-low')).toBe(true);
  });

  test('exit policy: errors fail, warnings only under --strict, info never', () => {
    const errors = lintThemeCss(TYPO);
    const warnings = lintThemeCss(WARN);
    expect(failsLint(errors, false)).toBe(true);
    expect(failsLint(warnings, false)).toBe(false);
    expect(failsLint(warnings, true)).toBe(true);
    expect(failsLint(lintThemeCss(GOOD), true)).toBe(false);
  });

  test('formats a header, one line per finding and a summary', () => {
    const lines = formatFindings('typo.css', lintThemeCss(TYPO));
    expect(lines[0]).toBe('typo.css');
    expect(lines[1]).toMatch(/^ {2}error {3}unknown-token-assigned {2}line 1:/);
    expect(lines.at(-1)).toMatch(/1 error, 0 warnings, \d+ info note/);
    expect(formatFindings('good.css', [])).toEqual([
      'good.css',
      '  no findings',
    ]);
    expect(countFindings(lintThemeCss(WARN))).toMatchObject({
      errors: 0,
      warnings: 1,
    });
  });
});

describe('themeLintWarnings (build and dev)', () => {
  test('a bundled theme is never linted', () => {
    expect(themeLintWarnings('dark', '/nowhere')).toEqual([]);
    expect(themeLintWarnings(undefined, '/nowhere')).toEqual([]);
  });

  test('errors and warnings in a local theme are one THEME_LINT warning per theme', () => {
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-lint-'));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'typo.css'), TYPO);
    writeFileSync(join(dir, 'good.css'), GOOD);
    const warnings = themeLintWarnings(['./typo.css', './good.css'], dir);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]!.code).toBe('THEME_LINT');
    expect(warnings[0]!.message).toContain('theme ./typo.css');
    expect(warnings[0]!.message).toContain('unknown-token-assigned');
  });

  test('info findings alone stay silent in build and dev', () => {
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-lint-'));
    writeFileSync(join(dir, 'low.css'), '.emiljs { --emiljs-fg: #eeeeee; }');
    expect(themeLintWarnings('./low.css', dir)).toEqual([]);
  });

  test('an unresolvable theme does not throw', () => {
    expect(themeLintWarnings('./missing.css', '/nowhere')).toEqual([]);
  });
});

describe('emiljs build', () => {
  test('warns about a bad theme the deck brings, and still builds', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-lint-'));
    writeFileSync(join(dir, 'typo.css'), TYPO);
    writeFileSync(
      join(dir, 'deck.md'),
      '---\ntheme: ./typo.css\n---\n\n# Hi\n',
    );
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    createCli().parse(
      [
        'node',
        'emiljs',
        'build',
        join(dir, 'deck.md'),
        '--out',
        join(dir, 'out'),
      ],
      { run: true },
    );
    await vi.waitFor(() => expect(log).toHaveBeenCalled());
    expect(warn.mock.calls.flat().join('\n')).toContain(
      'unknown-token-assigned',
    );
    expect(process.exitCode).toBe(0);
  });
});

describe('emiljs lint-theme', () => {
  const run = async (args: string[]) => {
    // Fresh spies per run, so the wait below sees only this command's output.
    vi.restoreAllMocks();
    process.exitCode = 0;
    const out = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    createCli().parse(['node', 'emiljs', 'lint-theme', ...args], {
      run: true,
    });
    await vi.waitFor(() => {
      expect(out.mock.calls.length + log.mock.calls.length).toBeGreaterThan(0);
    });
    return { out, log };
  };

  test('is registered with a --strict flag', () => {
    const cmd = createCli().commands.find((c) => c.name === 'lint-theme');
    expect(cmd?.options.map((o) => o.rawName)).toContain('--strict');
  });

  test('a clean theme exits zero', async () => {
    const { log } = await run([tmpFile('good.css', GOOD)]);
    expect(process.exitCode).toBe(0);
    expect(log.mock.calls.flat().join('\n')).toContain('good.css');
  });

  test('an error exits non-zero', async () => {
    await run([tmpFile('typo.css', TYPO)]);
    expect(process.exitCode).toBe(1);
  });

  test('a warning fails only under --strict', async () => {
    const file = tmpFile('warn.css', WARN);
    await run([file]);
    expect(process.exitCode).toBe(0);
    await run([file, '--strict']);
    expect(process.exitCode).toBe(1);
  });

  test('--json prints one result object with counts and per-file findings', async () => {
    const { out } = await run([tmpFile('typo.css', TYPO), '--json']);
    const payload = JSON.parse(out.mock.calls[0]![0] as string);
    expect(payload).toMatchObject({
      ok: true,
      command: 'lint-theme',
      errors: 1,
      passed: false,
    });
    expect(payload.files[0].findings[0].rule).toBe('unknown-token-assigned');
  });
});
