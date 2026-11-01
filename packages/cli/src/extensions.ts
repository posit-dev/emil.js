/**
 * Loading a deck's extensions (SPEC A47): the `extensions:` frontmatter list
 * resolved to extension objects and composed into a registry (`@emiljs/core`).
 * Core never touches the filesystem or `import()`s anything; this is the Node
 * half that does, and everything that follows from it:
 *
 * - Resolution order for a bare name: the first-party extensions this CLI
 *   bundles, then `emiljs-extensions/<name>/` or `emiljs-extensions/<name>.js`
 *   next to the deck. First-party names are reserved: a local folder or file with
 *   one is ignored with a warning (a `./` path deliberately replaces one). A
 *   `./` or `/` entry (or an object's `src`) is a path from the deck, to a `.js`
 *   file or an extension folder.
 * - A listed extension that cannot be loaded fails the build, naming it.
 * - Trust: on the untrusted (sanitizing) path a third-party module is never
 *   `import()`ed, since importing runs its top-level code. Only the first-party
 *   allowlist, which this module owns and an extension cannot claim for itself,
 *   loads there. `--no-extensions` likewise skips every third-party extension.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createExtensionRegistry } from '@emiljs/core';
import type { ExtensionInput, ExtensionRegistry } from '@emiljs/core';
import { loadExtensionFolder } from '@emiljs/extension';
import type {
  Extension,
  ExtensionEntry,
  ExtensionFileReader,
} from '@emiljs/extension';
import { ExtensionLoadError } from './errors.js';
import { consoleSink, type WarningSink } from './warnings.js';

/** First-party extensions by bare name, each loaded on demand. */
export type FirstPartyLoaders = Readonly<
  Record<string, () => Promise<Extension>>
>;

/**
 * The extensions this CLI ships. The names are reserved (a deck folder cannot
 * shadow them) and they are the only ones that load on the untrusted path.
 * Shiki and KaTeX join here when they move onto the extension API.
 */
export const FIRST_PARTY: FirstPartyLoaders = {};

export interface LoadExtensionsOptions {
  /** The deck's `extensions:` list (document frontmatter), if any. */
  entries: readonly ExtensionEntry[] | undefined;
  deckDir: string;
  /** The deck's document frontmatter, handed to extension hooks read-only. */
  frontmatter: Record<string, unknown>;
  /** `false` on the untrusted (sanitizing) path: no third-party module is imported. Default `true`. */
  trusted?: boolean;
  /** Skip every third-party extension (`--no-extensions`). */
  skipThirdParty?: boolean;
  /** Override the bundled first-party set (tests). */
  firstParty?: FirstPartyLoaders;
  onWarning?: WarningSink;
  /** Bypass Node's module cache for the entry file (the dev server re-reads edited extensions). */
  fresh?: boolean;
}

export interface LoadedExtensions {
  /** `undefined` when no extension ended up loaded, so a plain deck pays nothing. */
  registry?: ExtensionRegistry;
  /** One line saying what loaded and from where, for the CLI to print. */
  info?: string;
}

interface NormalizedEntry {
  kind: 'name' | 'path';
  ref: string;
  options: Record<string, unknown>;
  enabled: boolean;
}

const NAME = /^[a-z][a-z0-9-]*$/;
const PATHLIKE = /^(\.{1,2}[\\/]|[\\/])/;

function fail(message: string, cause?: unknown): never {
  throw new ExtensionLoadError(message, cause ? { cause } : {});
}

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

function nodeReader(fresh: boolean): ExtensionFileReader {
  return {
    readText(path) {
      try {
        return readFileSync(path, 'utf8');
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
        throw err;
      }
    },
    importModule(path) {
      const url = pathToFileURL(path).href;
      return import(fresh ? `${url}?v=${Date.now()}` : url);
    },
  };
}

const isDir = (p: string): boolean =>
  existsSync(p) && statSync(p).isDirectory();
const isFile = (p: string): boolean => existsSync(p) && statSync(p).isFile();

/** Loads one extension from an absolute folder or `.js` file path. */
async function loadFromPath(abs: string, fresh: boolean): Promise<Extension> {
  const reader = nodeReader(fresh);
  if (isDir(abs)) return loadExtensionFolder(abs, reader);
  const mod = (await reader.importModule(abs)) as { default?: unknown };
  const exported = 'default' in mod ? mod.default : mod;
  if (
    !exported ||
    typeof exported !== 'object' ||
    typeof (exported as Extension).name !== 'string'
  ) {
    throw new Error(
      `${abs} must default-export an extension object (defineExtension({ name, apiVersion, ... }))`,
    );
  }
  return exported as Extension;
}

/**
 * Resolves the deck's `extensions:` list and composes it. Throws
 * `ExtensionLoadError` for an entry that cannot be loaded, and for a registry
 * error (an unsupported `apiVersion`, a duplicate name). Non-blocking problems
 * (a reserved name, a conflict, bad options, a skipped extension) go to
 * `onWarning`.
 */
export async function loadExtensions(
  options: LoadExtensionsOptions,
): Promise<LoadedExtensions> {
  const warn = options.onWarning ?? consoleSink;
  const trusted = options.trusted !== false;
  const firstParty = options.firstParty ?? FIRST_PARTY;
  const fresh = options.fresh === true;
  const local = join(options.deckDir, 'emiljs-extensions');

  const inputs: ExtensionInput[] = [];
  for (const entry of normalizeEntries(options.entries)) {
    if (!entry.enabled) continue;
    const isFirstParty =
      entry.kind === 'name' && Object.hasOwn(firstParty, entry.ref);

    if (entry.kind === 'name' && isFirstParty) {
      const shadow = [join(local, entry.ref), join(local, `${entry.ref}.js`)];
      if (shadow.some((p) => isDir(p) || isFile(p))) {
        warn({
          code: 'EXTENSION_NAME_RESERVED',
          message: `extension "${entry.ref}" is built in; the emiljs-extensions/${entry.ref} next to the deck is ignored (use ./emiljs-extensions/${entry.ref} to replace it)`,
        });
      }
      try {
        inputs.push({
          extension: await firstParty[entry.ref]!(),
          options: entry.options,
          source: 'built-in',
        });
      } catch (err) {
        fail(`extension "${entry.ref}": ${(err as Error).message}`, err);
      }
      continue;
    }

    // Everything past here is third-party code. Skip it before resolving or
    // importing anything: importing runs the module's top-level code.
    if (!trusted || options.skipThirdParty) {
      warn({
        code: 'EXTENSION_SKIPPED',
        message: `extension "${entry.ref}" was not loaded (${
          trusted
            ? '--no-extensions'
            : 'third-party extensions never run on the sanitizing path'
        })`,
      });
      continue;
    }

    let abs: string;
    let source: string;
    if (entry.kind === 'path') {
      abs = resolve(options.deckDir, entry.ref);
      source = entry.ref;
      if (!isDir(abs) && !isFile(abs)) {
        fail(`extension "${entry.ref}": no such file or folder (${abs})`);
      }
    } else {
      const candidates = [
        join(local, entry.ref),
        join(local, `${entry.ref}.js`),
        join(local, `${entry.ref}.mjs`),
      ];
      const found = candidates.find((p) => isDir(p) || isFile(p));
      if (!found) {
        fail(
          `extension "${entry.ref}": not built in, and not found in emiljs-extensions/ next to the deck (looked for emiljs-extensions/${entry.ref}/ and emiljs-extensions/${entry.ref}.js)`,
        );
      }
      abs = found;
      source = `emiljs-extensions/${entry.ref}${isDir(found) ? '' : found.endsWith('.mjs') ? '.mjs' : '.js'}`;
    }
    try {
      inputs.push({
        extension: await loadFromPath(abs, fresh),
        options: entry.options,
        source,
      });
    } catch (err) {
      fail(`extension "${entry.ref}": ${(err as Error).message}`, err);
    }
  }

  if (inputs.length === 0) return {};
  let registry: ExtensionRegistry;
  try {
    registry = createExtensionRegistry(inputs, {
      mode: trusted ? 'trusted' : 'untrusted',
      frontmatter: options.frontmatter,
    });
  } catch (err) {
    fail((err as Error).message, err);
  }
  for (const message of registry.warnings) {
    warn({ code: 'EXTENSION_WARNING', message });
  }
  const info = `extensions: ${registry.report
    .map((e) => `${e.name} (${e.source})`)
    .join(', ')}`;
  return { registry, info };
}

/** Forwards what extension hooks reported (`ctx.warn`) after `from` as build warnings. */
export function forwardExtensionWarnings(
  registry: ExtensionRegistry | undefined,
  from: number,
  warn: WarningSink,
): void {
  if (!registry) return;
  for (const message of registry.warnings.slice(from)) {
    warn({ code: 'EXTENSION_WARNING', message });
  }
}
