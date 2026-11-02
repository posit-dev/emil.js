/**
 * Reading the `extensions:` list (SPEC A47) into one shape. Pure: no filesystem,
 * no `import()`, so the single-file embedded build can export it and a host that
 * loads extensions itself (quarto-cli's Deno) reads the entries exactly as the
 * CLI does.
 */
import type { ExtensionEntry } from '@emiljs/extension';
import { ExtensionLoadError } from './errors.js';

function fail(message: string, cause?: unknown): never {
  throw new ExtensionLoadError(message, cause ? { cause } : {});
}

export interface NormalizedEntry {
  kind: 'name' | 'path';
  ref: string;
  options: Record<string, unknown>;
  enabled: boolean;
}

const NAME = /^[a-z][a-z0-9-]*$/;
const PATHLIKE = /^(\.{1,2}[\\/]|[\\/])/;

/** Reads the three entry forms (A47) into one shape, rejecting anything ambiguous. */
export function normalizeEntries(
  entries: readonly ExtensionEntry[] | undefined,
): NormalizedEntry[] {
  return (entries ?? []).map((entry, i) => {
    const where = `extensions[${i}]`;
    if (typeof entry === 'string') {
      if (PATHLIKE.test(entry)) {
        return { kind: 'path', ref: entry, options: {}, enabled: true };
      }
      if (!NAME.test(entry)) {
        fail(
          `${where}: "${entry}" is neither a bare extension name (lower case letters, digits, hyphens) nor a path (paths start with ./ or /)`,
        );
      }
      return { kind: 'name', ref: entry, options: {}, enabled: true };
    }
    if (!entry || typeof entry !== 'object') {
      fail(`${where}: expected a name, a path or an object with name or src`);
    }
    const { name, src, options, enabled } = entry;
    if ((name === undefined) === (src === undefined)) {
      fail(`${where}: give exactly one of \`name\` or \`src\``);
    }
    if (name !== undefined && !NAME.test(name)) {
      fail(
        `${where}: "${name}" is not a valid extension name (lower case letters, digits, hyphens); use \`src\` for a path`,
      );
    }
    return {
      kind: name !== undefined ? 'name' : 'path',
      ref: (name ?? src)!,
      options: options ?? {},
      enabled: enabled !== false,
    };
  });
}
