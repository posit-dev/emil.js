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
import type {
  DocumentConfig,
  ExtensionInput,
  ExtensionRegistry,
} from '@emiljs/core';
import { loadExtensionFolder } from '@emiljs/extension';
import type {
  Extension,
  ExtensionEntry,
  ExtensionFileReader,
} from '@emiljs/extension';
import { BUILT_IN_NAMES, builtinDefaults } from './builtins.js';
import { ExtensionLoadError } from './errors.js';
import { loadHighlighter } from './highlight.js';
import type { HighlightKeys, Highlighter } from './highlight-setup.js';
import { consoleSink, type WarningSink } from './warnings.js';

/** First-party extensions by bare name, each loaded on demand. */
export type FirstPartyLoaders = Readonly<
  Record<string, () => Promise<Extension>>
>;

/**
 * The optional extensions this CLI ships (listed by name in a deck). The names
 * are reserved (a deck folder cannot shadow them) and they are the only ones
 * that load on the untrusted path. The always-present defaults, Shiki and
 * KaTeX, are not here: they are registered by `builtinDefaults` and a deck
 * configures them in place (`BUILT_IN_NAMES`).
 */
export const FIRST_PARTY: FirstPartyLoaders = {
  // Loaded on demand: the Graphviz WASM is only paid for by a deck that lists it,
  // and it is never part of the single-file embedded build.
  graphviz: async () =>
    (await import('@emiljs/ext-graphviz')).createGraphvizExtension(),
};

export interface LoadExtensionsOptions {
  /** The deck's `extensions:` list (document frontmatter), if any. */
  entries: readonly ExtensionEntry[] | undefined;
  deckDir: string;
  /**
   * The deck's Markdown, so the built-in Shiki default can load only the
   * languages the fences use (and is skipped when there is nothing to
   * highlight). Without it Shiki is not registered.
   */
  source?: string;
  /** The deck's document frontmatter, handed to extension hooks read-only. */
  frontmatter: Record<string, unknown>;
  /** `false` on the untrusted (sanitizing) path: no third-party module is imported. Default `true`. */
  trusted?: boolean;
  /** Skip every third-party extension (`--no-extensions`). */
  skipThirdParty?: boolean;
  /** Override the bundled first-party set (tests). */
  firstParty?: FirstPartyLoaders;
  onWarning?: WarningSink;
  /** The dev server: a Shiki setup that fails is a warning and the code stays plain, not an error. */
  lenientHighlighter?: boolean;
  /** Bypass Node's module cache for the entry file (the dev server re-reads edited extensions). */
  fresh?: boolean;
  /**
   * Import a local extension module in place of Node's `import()`. The dev
   * server passes Vite's `ssrLoadModule`, which re-evaluates an edited module
   * and everything that imports it, and knows the module graph to watch.
   */
  importModule?: (path: string) => Promise<unknown>;
}

export interface LoadedExtensions {
  /** The built-in defaults plus everything the deck listed. */
  registry: ExtensionRegistry;
  /** The built-in Shiki's setup findings (a grammar that would not load, languages it cannot highlight); `build()` reports them. */
  highlighter?: Highlighter;
  /** One line saying what the deck listed loaded and from where, for the CLI to print. Absent when it listed nothing. */
  info?: string;
  /**
   * The local files the deck's third-party extensions were read from (an entry
   * file, or a folder's `index.js`, `style.css`, `runtime.js` and `template.md`,
   * present or not), absolute. The files those modules import are not here: the
   * dev server learns them from its module graph.
   */
  files: string[];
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

function nodeReader(
  fresh: boolean,
  files: Set<string>,
  importModule?: (path: string) => Promise<unknown>,
): ExtensionFileReader {
  return {
    readText(path) {
      files.add(path);
      try {
        return readFileSync(path, 'utf8');
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
        throw err;
      }
    },
    importModule(path) {
      files.add(path);
      if (importModule) return importModule(path);
      const url = pathToFileURL(path).href;
      return import(fresh ? `${url}?v=${Date.now()}` : url);
    },
  };
}

const isDir = (p: string): boolean =>
  existsSync(p) && statSync(p).isDirectory();
const isFile = (p: string): boolean => existsSync(p) && statSync(p).isFile();

/** Loads one extension from an absolute folder or `.js` file path. */
async function loadFromPath(
  abs: string,
  reader: ExtensionFileReader,
): Promise<Extension> {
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
  const files = new Set<string>();
  const reader = nodeReader(fresh, files, options.importModule);
  const local = join(options.deckDir, 'emiljs-extensions');

  /** A local folder or file named like a built-in is ignored, with a warning. */
  function warnIfShadowed(name: string): void {
    const shadow = [join(local, name), join(local, `${name}.js`)];
    if (shadow.some((p) => isDir(p) || isFile(p))) {
      warn({
        code: 'EXTENSION_NAME_RESERVED',
        message: `extension "${name}" is built in; the emiljs-extensions/${name} next to the deck is ignored (use ./emiljs-extensions/${name} to replace it)`,
      });
    }
  }

  const inputs: ExtensionInput[] = [];
  const listedBuiltIns = new Set<string>();
  for (const entry of normalizeEntries(options.entries)) {
    const isBuiltIn =
      entry.kind === 'name' &&
      (BUILT_IN_NAMES as readonly string[]).includes(entry.ref);
    if (isBuiltIn) {
      // A default: the entry configures it in place (shiki reads its own
      // entry, see `shikiSetting`) and never adds a second copy.
      listedBuiltIns.add(entry.ref);
      if (entry.ref === 'katex' && !entry.enabled) {
        warn({
          code: 'EXTENSION_WARNING',
          message: 'extension "katex" cannot be turned off; math is always on',
        });
      }
      warnIfShadowed(entry.ref);
      continue;
    }
    if (!entry.enabled) continue;
    const isFirstParty =
      entry.kind === 'name' && Object.hasOwn(firstParty, entry.ref);

    if (entry.kind === 'name' && isFirstParty) {
      warnIfShadowed(entry.ref);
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
        extension: await loadFromPath(abs, reader),
        options: entry.options,
        source,
      });
    } catch (err) {
      fail(`extension "${entry.ref}": ${(err as Error).message}`, err);
    }
  }

  // Shiki is a first-party extension, so it loads on the untrusted path too.
  let highlighter: Highlighter | undefined;
  if (options.source !== undefined) {
    try {
      highlighter = await loadHighlighter(
        options.frontmatter as HighlightKeys & Pick<DocumentConfig, 'theme'>,
        options.source,
        options.deckDir,
      );
    } catch (err) {
      if (!options.lenientHighlighter) {
        fail(`extension "shiki": ${(err as Error).message}`, err);
      }
      warn({
        code: 'HIGHLIGHT_SETUP_FAILED',
        message: `shiki: ${(err as Error).message}`,
      });
    }
  }
  let registry: ExtensionRegistry;
  try {
    registry = createExtensionRegistry(inputs, {
      mode: trusted ? 'trusted' : 'untrusted',
      frontmatter: options.frontmatter,
      defaults: builtinDefaults({ highlighter, warn }),
    });
  } catch (err) {
    fail((err as Error).message, err);
  }
  for (const message of registry.warnings) {
    warn({ code: 'EXTENSION_WARNING', message });
  }
  // A deck that lists nothing prints nothing: the defaults are always there.
  const shown = registry.report.filter(
    (e) => !e.isDefault || listedBuiltIns.has(e.name),
  );
  const info =
    shown.length > 0
      ? `extensions: ${shown.map((e) => `${e.name} (${e.source})`).join(', ')}`
      : undefined;
  return { registry, highlighter, info, files: [...files] };
}

export { forwardExtensionWarnings } from './extension-warnings.js';
