import { describe, expect, test } from 'vitest';
import { createCli } from '../src/cli.js';
import { ERROR_CODES } from '../src/errors.js';

// The docs site's CLI reference page is generated from createCli() plus a prose
// file. These tests are the coverage guard: every command, option and error
// code is on the page, and the prose file names nothing that no longer exists.

const lib = (name: string): string =>
  new URL(`../../../docs/scripts/lib/${name}`, import.meta.url).href;
const { renderCliReference, flagName } = (await import(
  lib('cli-reference.mjs')
)) as {
  renderCliReference: (cli: unknown, codes: unknown, text: unknown) => string;
  flagName: (rawName: string) => string;
};
const text = (await import(lib('cli-reference-text.mjs'))) as {
  COMMANDS: Record<string, { synopsis?: string[] }>;
  OPTIONS: Record<string, unknown>;
  GLOBAL_TEXT: Record<string, string>;
};

const cli = createCli();
const commands = cli.commands.filter((c) => c.name !== '');
const page = renderCliReference(cli, ERROR_CODES, text);

describe('the generated CLI reference', () => {
  test('has a section for every command, with a synopsis', () => {
    for (const c of commands) {
      expect(page, c.name).toContain(`## ${c.name} {#${c.name}}`);
      expect(
        text.COMMANDS[c.name]?.synopsis,
        `${c.name} synopsis`,
      ).toBeTruthy();
    }
  });

  test('has a row with a stable id for every option of every command', () => {
    for (const c of commands) {
      for (const o of c.options) {
        expect(page, `${c.name} ${o.rawName}`).toContain(
          `<tr id="${c.name}-${flagName(o.rawName)}">`,
        );
      }
    }
  });

  test('has a row for every global option', () => {
    for (const o of cli.globalCommand.options) {
      expect(page, o.rawName).toContain(
        `<tr id="global-${flagName(o.rawName)}">`,
      );
    }
  });

  test('lists every error code', () => {
    for (const code of Object.keys(ERROR_CODES))
      expect(page).toContain(`<code>${code}</code>`);
  });

  test('the prose file names only commands and options that exist', () => {
    const names = new Set(commands.map((c) => c.name));
    for (const name of Object.keys(text.COMMANDS))
      expect(names, name).toContain(name);
    const known = new Set(
      commands.flatMap((c) =>
        c.options.map((o) => `${c.name} --${flagName(o.rawName)}`),
      ),
    );
    for (const key of Object.keys(text.OPTIONS))
      expect(known, key).toContain(key);
    const globals = new Set(
      cli.globalCommand.options.map((o) => flagName(o.rawName)),
    );
    for (const key of Object.keys(text.GLOBAL_TEXT))
      expect(globals, key).toContain(key);
  });
});
