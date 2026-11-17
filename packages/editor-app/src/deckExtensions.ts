/**
 * The deck's extensions in the editor (extension system, P3). The editor is a
 * webview, so it loads first-party extensions that are not built into its hooks
 * already (today `graphviz`) as objects, on demand, and local extensions from
 * the open deck's folder through its storage adapter: `emiljs-extensions/<name>/`
 * (folder form), `emiljs-extensions/<name>.js` or `.mjs`, or a `./` path (or an
 * object's `src`). The resolution order matches the CLI: first-party names win
 * and are reserved. A local module is imported from a data URL, so it must be
 * self-contained (a relative `import` inside it does not resolve here). An
 * entry that cannot be loaded is reported once and the deck renders without it.
 * Shiki and KaTeX stay on `deckHighlight.ts` and `deckMath.ts`.
 *
 * The registry is handed to `<Deck extensions>` and the slides are memoized, so
 * like the highlighter the caller remounts `<Deck>` when it changes (the
 * returned epoch).
 */
import { useEffect, useRef, useState } from 'react';
import { createExtensionRegistry, validateExtensionsKey } from '@emiljs/core';
import type { DocumentConfig, ExtensionRegistry } from '@emiljs/core';
import { loadExtensionFolder } from '@emiljs/extension';
import type { Extension, ExtensionFileReader } from '@emiljs/extension';
import type { StorageAdapter } from './storage/adapter.js';

type FileAccess = Pick<StorageAdapter, 'readFile'>;

/** First-party extensions the editor can supply, each loaded on demand. */
const FIRST_PARTY: Record<string, () => Promise<Extension>> = {
  graphviz: async () =>
    (await import('@emiljs/ext-graphviz')).createGraphvizExtension(),
};

/** Built into the editor's own hooks, so listing them needs nothing here. */
const BUILT_IN = new Set(['shiki', 'katex']);

interface Wanted {
  /** `name` is a bare name (first-party, else `emiljs-extensions/`); `path` is a deck-relative path. */
  kind: 'name' | 'path';
  ref: string;
  options: Record<string, unknown>;
}

const PATHLIKE = /^\.{1,2}[\\/]/;

/** A `./`-style path normalized to a folder-relative one, or undefined when it leaves the folder or is absolute. */
export function relativeDeckPath(ref: string): string | undefined {
  if (!PATHLIKE.test(ref)) return undefined;
  const out: string[] = [];
  for (const part of ref.split(/[\\/]+/)) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (out.length === 0) return undefined;
      out.pop();
    } else out.push(part);
  }
  return out.length > 0 ? out.join('/') : undefined;
}

/** The deck's `extensions:` entries, minus the built-ins and the disabled. */
function entries(frontmatter: Pick<DocumentConfig, 'extensions'>): Wanted[] {
  const wanted: Wanted[] = [];
  for (const entry of frontmatter.extensions ?? []) {
    const ref = typeof entry === 'string' ? entry : (entry?.name ?? entry?.src);
    if (!ref) continue;
    if (typeof entry === 'object' && entry.enabled === false) continue;
    const isPath =
      typeof entry === 'string' ? PATHLIKE.test(ref) : entry.src !== undefined;
    if (!isPath && BUILT_IN.has(ref)) continue;
    wanted.push({
      kind: isPath ? 'path' : 'name',
      ref,
      options: (typeof entry === 'object' ? entry.options : undefined) ?? {},
    });
  }
  return wanted;
}

/** Reads files and imports modules through the deck folder's adapter. */
function adapterReader(files: FileAccess): ExtensionFileReader {
  const decoder = new TextDecoder();
  const read = async (path: string): Promise<string | undefined> => {
    try {
      return decoder.decode(await files.readFile(path));
    } catch {
      return undefined;
    }
  };
  return {
    readText: read,
    async importModule(path) {
      const text = await read(path);
      if (text === undefined) throw new Error(`cannot read ${path}`);
      // A data: URL rather than a blob: one, which Node (the tests) cannot import.
      const url = `data:text/javascript;charset=utf-8,${encodeURIComponent(text)}`;
      return await import(/* @vite-ignore */ url);
    },
  };
}

/** Loads one local extension: a folder (with `index.js`) or a single module file. */
async function loadLocal(
  rel: string,
  reader: ExtensionFileReader,
): Promise<Extension | undefined> {
  if ((await reader.readText(`${rel}/index.js`)) !== undefined) {
    return loadExtensionFolder(rel, reader);
  }
  if ((await reader.readText(rel)) === undefined) return undefined;
  const mod = (await reader.importModule(rel)) as { default?: unknown };
  const exported = 'default' in mod ? mod.default : mod;
  if (
    !exported ||
    typeof exported !== 'object' ||
    typeof (exported as Extension).name !== 'string'
  ) {
    throw new Error(
      `${rel} must default-export an extension object (defineExtension({ name, apiVersion, ... }))`,
    );
  }
  return exported as Extension;
}

/** Resolves one wanted entry to an extension, or throws a message naming it. */
async function resolve(
  w: Wanted,
  files: FileAccess | undefined,
): Promise<{ extension: Extension; source: string }> {
  if (w.kind === 'name' && Object.hasOwn(FIRST_PARTY, w.ref)) {
    return { extension: await FIRST_PARTY[w.ref]!(), source: 'built-in' };
  }
  if (!files) {
    throw new Error(
      `Extension ${w.ref} needs the deck's folder, and none is open.`,
    );
  }
  const reader = adapterReader(files);
  const candidates =
    w.kind === 'path'
      ? [relativeDeckPath(w.ref)]
      : [
          `emiljs-extensions/${w.ref}`,
          `emiljs-extensions/${w.ref}.js`,
          `emiljs-extensions/${w.ref}.mjs`,
        ];
  if (candidates[0] === undefined) {
    throw new Error(
      `Extension ${w.ref}: a path must stay inside the deck's folder.`,
    );
  }
  for (const rel of candidates) {
    try {
      const extension = await loadLocal(rel!, reader);
      if (extension) return { extension, source: rel! };
    } catch (err) {
      throw new Error(
        `Extension ${w.ref}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  throw new Error(
    w.kind === 'path'
      ? `Extension ${w.ref}: no such file or folder.`
      : `Extension ${w.ref}: not built in, and not found in emiljs-extensions/ next to the deck.`,
  );
}

/** A stable key for what is wanted (the parsed frontmatter changes identity on every edit). */
export function extensionsKey(
  frontmatter: Pick<DocumentConfig, 'extensions'>,
  folder?: string,
): string {
  return JSON.stringify([entries(frontmatter), folder ?? null]);
}

export function useDeckExtensions(
  frontmatter: DocumentConfig,
  onMessage?: (message: string) => void,
  files?: FileAccess & { readonly root?: string },
): { registry: ExtensionRegistry | undefined; epoch: number } {
  const key = extensionsKey(frontmatter, files?.root);
  const [state, setState] = useState<{
    registry: ExtensionRegistry | undefined;
    epoch: number;
  }>({ registry: undefined, epoch: 0 });
  const reported = useRef('');
  const frontmatterRef = useRef(frontmatter);
  frontmatterRef.current = frontmatter;
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;
  const filesRef = useRef(files);
  filesRef.current = files;

  useEffect(() => {
    let cancelled = false;
    const [wanted] = JSON.parse(key) as [Wanted[], string | null];
    const clear = () =>
      setState((s) =>
        s.registry ? { registry: undefined, epoch: s.epoch + 1 } : s,
      );
    const problems: string[] = [];
    /** One message for everything found, once per key. */
    const report = (tail: string): void => {
      if (problems.length === 0 || reported.current === key) return;
      reported.current = key;
      onMessageRef.current?.(`${problems.join(' ')}${tail}`);
    };
    const checkKey = (
      schemas: ReadonlyArray<{ name: string; schema: Record<string, unknown> }>,
    ): void => {
      problems.push(
        ...validateExtensionsKey(frontmatterRef.current.extensions, schemas),
      );
    };
    if (wanted.length === 0) {
      checkKey([]);
      report('');
      clear();
      return;
    }
    void Promise.all(
      wanted.map(async (w) => {
        try {
          const { extension, source } = await resolve(w, filesRef.current);
          return { extension, options: w.options, source };
        } catch (err) {
          problems.push(err instanceof Error ? err.message : String(err));
          return undefined;
        }
      }),
    )
      .then((all) => {
        if (cancelled) return;
        const inputs = all.filter((i) => i !== undefined);
        const loadFailures = problems.length;
        if (inputs.length === 0) {
          checkKey([]);
          report(
            loadFailures > 0
              ? ` The deck shows without ${loadFailures > 1 ? 'them' : 'it'}.`
              : '',
          );
          clear();
          return;
        }
        const registry = createExtensionRegistry(inputs, {
          mode: 'trusted',
          frontmatter: frontmatterRef.current as unknown as Record<
            string,
            unknown
          >,
        });
        checkKey(registry.optionsSchemas);
        report(
          loadFailures > 0
            ? ` The deck shows without ${loadFailures > 1 ? 'them' : 'it'}.`
            : '',
        );
        setState((s) => ({ registry, epoch: s.epoch + 1 }));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        clear();
        onMessageRef.current?.(
          err instanceof Error ? err.message : String(err),
        );
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  return state;
}
