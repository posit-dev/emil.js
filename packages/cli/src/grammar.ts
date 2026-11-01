/**
 * `emiljs grammar` (issue #410): download TextMate grammars from the
 * `tm-grammars` package into the deck folder, as an explicit author action, so
 * the `shiki` extension's `langs` option has files to point at. Builds never touch the network; only
 * these commands do.
 *
 * `tm-grammars` ships one JSON file per grammar plus an `index.js` catalog
 * (names, aliases, embedded languages, license). The catalog is a JS data
 * literal, not JSON, so it is read with `parseCatalogSource` rather than
 * evaluated: nothing fetched is ever run.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { parse } from '@emiljs/core';
import { readHighlightSetup } from './highlight-setup.js';

/** The `tm-grammars` release used unless a lock file or `--grammars-version` says otherwise. */
export const TM_GRAMMARS_VERSION = '1.32.22';

/** The lock file written beside the grammars: which release they came from, and each file's checksum. */
export const LOCK_FILE = 'grammars.lock.json';

/** Fence names that ask for no highlighting, so there is nothing to download for them. */
const PLAIN_LANGS = new Set(['text', 'txt', 'plain', 'plaintext']);

/** What the `tm-grammars` catalog says about one grammar. */
export interface CatalogEntry {
  name: string;
  displayName?: string;
  aliases?: string[];
  /** Languages the grammar embeds (julia needs cpp); they have to be loaded for it to highlight fully. */
  embedded?: string[];
  license?: string;
  licenseUrl?: string;
  source?: string;
}

/** Which highlighter the grammars are for: `quarto` has only the embedded build's fixed languages. */
export type GrammarTarget = 'emiljs' | 'quarto';

export interface GrammarOptions {
  /** Where grammars are written (absolute, or relative to the working directory). */
  dir: string;
  /** Injected for tests; defaults to the global `fetch`. */
  fetch?: typeof fetch;
  /** The `tm-grammars` release; defaults to the lock file's, else `TM_GRAMMARS_VERSION`. */
  version?: string;
  target?: GrammarTarget;
  /** The directory printed paths are relative to (the deck's); defaults to the working directory. */
  relativeTo?: string;
}

export interface GrammarResult {
  /** Files written, grammars and licenses and the lock file. */
  written: string[];
  /** Human-readable lines: what was added, what was not found, the frontmatter to add. */
  lines: string[];
}

/**
 * Turns the catalog's JS literal (single quotes, bare keys, trailing commas)
 * into JSON, without evaluating it. Only the `grammars` array is read.
 */
export function parseCatalogSource(source: string): CatalogEntry[] {
  const start = source.indexOf('export const grammars =');
  if (start < 0) throw new Error('tm-grammars: no `grammars` catalog found');
  const open = source.indexOf('[', start);
  const end = source.indexOf('\nexport const', open);
  const text = source.slice(open, end < 0 ? undefined : end).trimEnd();

  let json = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === "'" || ch === '"') {
      let value = '';
      for (i++; i < text.length && text[i] !== ch; i++) {
        if (text[i] === '\\') {
          const next = text[++i]!;
          value += next === "'" ? "'" : `\\${next}`;
        } else value += text[i] === '"' ? '\\"' : text[i];
      }
      json += `"${value}"`;
    } else if (/[A-Za-z_$]/.test(ch)) {
      let word = ch;
      while (/[\w$]/.test(text[i + 1] ?? '')) word += text[++i];
      json += /^\s*:/.test(text.slice(i + 1)) ? `"${word}"` : word;
    } else if (ch === ',') {
      // Trailing comma: JSON has none.
      if (!/^\s*[\]}]/.test(text.slice(i + 1))) json += ',';
    } else json += ch;
  }
  const entries = JSON.parse(json.replace(/;\s*$/, '')) as CatalogEntry[];
  return entries;
}

function sha256(bytes: Uint8Array | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function unpkg(version: string, path: string): string {
  return `https://unpkg.com/tm-grammars@${version}/${path}`;
}

async function get(doFetch: typeof fetch, url: string): Promise<Uint8Array> {
  const res = await doFetch(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`.trim());
  return new Uint8Array(await res.arrayBuffer());
}

interface Lock {
  'tm-grammars': string;
  grammars: Record<string, { sha256: string; license?: string }>;
}

function readLock(dir: string): Lock | undefined {
  try {
    return JSON.parse(readFileSync(join(dir, LOCK_FILE), 'utf8')) as Lock;
  } catch {
    return undefined;
  }
}

export async function loadCatalog(
  version: string,
  doFetch: typeof fetch = fetch,
): Promise<CatalogEntry[]> {
  const bytes = await get(doFetch, unpkg(version, 'index.js'));
  return parseCatalogSource(new TextDecoder().decode(bytes));
}

/** The catalog entry a language name or alias refers to. */
export function findEntry(
  catalog: CatalogEntry[],
  lang: string,
): CatalogEntry | undefined {
  const key = lang.toLowerCase();
  return catalog.find(
    (e) => e.name === key || e.aliases?.some((a) => a.toLowerCase() === key),
  );
}

/** Names (and aliases) of the languages a target already has without a grammar file. */
async function builtInNames(
  catalog: CatalogEntry[],
  target: GrammarTarget,
): Promise<Set<string>> {
  const names = new Set<string>();
  if (target === 'quarto') {
    const { EMBEDDED_LANGUAGES } = await import('@emiljs/ext-shiki/embedded');
    for (const lang of EMBEDDED_LANGUAGES) {
      const entry = findEntry(catalog, lang);
      names.add(lang);
      for (const alias of entry?.aliases ?? []) names.add(alias.toLowerCase());
    }
  } else {
    const { SHIKI_LANGUAGES } = await import('@emiljs/ext-shiki');
    for (const lang of SHIKI_LANGUAGES) names.add(lang);
  }
  return names;
}

/** `names` plus every language their grammars embed, transitively, in a stable order. */
function withEmbedded(
  catalog: CatalogEntry[],
  names: string[],
  skip: Set<string>,
): { entries: CatalogEntry[]; unknown: string[] } {
  const entries = new Map<string, CatalogEntry>();
  const unknown: string[] = [];
  const queue = names.map((n) => ({ lang: n, requested: true }));
  while (queue.length > 0) {
    const { lang, requested } = queue.shift()!;
    const entry = findEntry(catalog, lang);
    if (!entry) {
      if (requested) unknown.push(lang);
      continue;
    }
    if (entries.has(entry.name)) continue;
    if (!requested && (skip.has(entry.name) || skip.has(lang))) continue;
    entries.set(entry.name, entry);
    for (const dep of entry.embedded ?? [])
      queue.push({ lang: dep, requested: false });
  }
  return { entries: [...entries.values()], unknown };
}

async function download(
  entries: CatalogEntry[],
  opts: GrammarOptions,
  version: string,
): Promise<{ written: string[]; failed: { name: string; reason: string }[] }> {
  const doFetch = opts.fetch ?? fetch;
  const dir = resolve(opts.dir);
  mkdirSync(dir, { recursive: true });
  const lock: Lock = readLock(dir) ?? { 'tm-grammars': version, grammars: {} };
  if (lock['tm-grammars'] !== version) {
    // Files from another release stay recorded under their own checksum only if
    // the release matches; a new release starts a fresh record.
    lock['tm-grammars'] = version;
    lock.grammars = {};
  }
  const written: string[] = [];
  const failed: { name: string; reason: string }[] = [];

  for (const entry of entries) {
    let bytes: Uint8Array;
    try {
      bytes = await get(doFetch, unpkg(version, `grammars/${entry.name}.json`));
      JSON.parse(new TextDecoder().decode(bytes));
    } catch (err) {
      failed.push({ name: entry.name, reason: (err as Error).message });
      continue;
    }
    const grammarFile = join(dir, `${entry.name}.json`);
    writeFileSync(grammarFile, bytes);
    written.push(grammarFile);

    let licenseText: string;
    try {
      if (!entry.licenseUrl) throw new Error('no license URL');
      licenseText = new TextDecoder().decode(
        await get(doFetch, entry.licenseUrl),
      );
    } catch {
      licenseText =
        `License: ${entry.license ?? 'unknown'}\n` +
        (entry.licenseUrl ? `Text: ${entry.licenseUrl}\n` : '');
    }
    const licenseFile = join(dir, `${entry.name}.LICENSE`);
    const header =
      `${entry.displayName ?? entry.name} grammar, from tm-grammars@${version}\n` +
      (entry.source ? `Source: ${entry.source}\n` : '') +
      `License: ${entry.license ?? 'unknown'}\n\n`;
    writeFileSync(licenseFile, header + licenseText);
    written.push(licenseFile);

    lock.grammars[entry.name] = {
      sha256: sha256(bytes),
      ...(entry.license ? { license: entry.license } : {}),
    };
  }
  if (written.length > 0) {
    const lockFile = join(dir, LOCK_FILE);
    writeFileSync(lockFile, `${JSON.stringify(lock, null, 2)}\n`);
    written.push(lockFile);
  }
  return { written, failed };
}

/** The frontmatter to add for these grammars, in the target's form. */
export function frontmatterFor(
  entries: CatalogEntry[],
  dir: string,
  target: GrammarTarget,
): string[] {
  const posixDir = dir.split('\\').join('/').replace(/\/+$/, '');
  const items = entries.map((e) => {
    const path = `${posixDir}/${e.name}.json`;
    return e.aliases?.length
      ? `- { path: ${path}, aliases: [${e.aliases.join(', ')}] }`
      : `- ${path}`;
  });
  const pad = target === 'quarto' ? '    ' : '';
  const head = [
    ...(target === 'quarto' ? ['format:', '  emiljs:'] : []),
    `${pad}extensions:`,
    `${pad}  - name: shiki`,
    `${pad}    options:`,
    `${pad}      langs:`,
  ];
  return [...head, ...items.map((i) => `${pad}        ${i}`)];
}

async function run(
  names: string[],
  opts: GrammarOptions,
  skip: (catalog: CatalogEntry[]) => Promise<Set<string>> | Set<string>,
): Promise<GrammarResult> {
  const target = opts.target ?? 'emiljs';
  const version =
    opts.version ??
    readLock(resolve(opts.dir))?.['tm-grammars'] ??
    TM_GRAMMARS_VERSION;
  const catalog = await loadCatalog(version, opts.fetch);
  const { entries, unknown } = withEmbedded(
    catalog,
    names,
    await skip(catalog),
  );
  const { written, failed } = await download(entries, opts, version);

  const ok = entries.filter((e) => !failed.some((f) => f.name === e.name));
  const lines: string[] = [];
  if (ok.length > 0) {
    lines.push(
      `Downloaded ${ok.length} grammar(s) from tm-grammars@${version} into ${opts.dir}:`,
    );
    for (const e of ok) {
      const extra = names.some((n) => findEntry(catalog, n) === e)
        ? ''
        : ' (embedded by another grammar)';
      lines.push(`  ${e.name} (${e.license ?? 'unknown license'})${extra}`);
    }
  }
  for (const f of failed)
    lines.push(`Could not download ${f.name}: ${f.reason}`);
  if (unknown.length > 0) {
    lines.push(
      `Not in tm-grammars: ${unknown.join(', ')} (try: emiljs grammar list <query>)`,
    );
  }
  if (ok.length > 0) {
    const printed = opts.relativeTo
      ? relative(opts.relativeTo, resolve(opts.dir)) || '.'
      : opts.dir;
    lines.push('', 'Add this to the deck frontmatter:');
    lines.push(...frontmatterFor(ok, printed, target));
  }
  return { written, lines };
}

/** `emiljs grammar add <lang...>`: download the named grammars and what they embed. */
export function addGrammars(
  langs: string[],
  opts: GrammarOptions,
): Promise<GrammarResult> {
  const target = opts.target ?? 'emiljs';
  // Only what the target already bundles is skipped as an embedded dependency;
  // an explicitly requested language is always downloaded.
  return run(langs, opts, async (catalog) =>
    target === 'quarto' ? builtInNames(catalog, target) : new Set(),
  );
}

/** `emiljs grammar fetch <deck>`: download grammars for the deck's fence languages the target lacks. */
export async function fetchGrammars(
  deckPath: string,
  opts: GrammarOptions,
): Promise<GrammarResult> {
  const target = opts.target ?? 'emiljs';
  const source = readFileSync(deckPath, 'utf8');
  const deckDir = dirname(resolve(deckPath));
  const dir = resolve(deckDir, opts.dir);
  const own = readHighlightSetup(parse(source).frontmatter, deckDir);
  const have = new Set<string>(
    own.grammars.flatMap((g) => [g.name, ...(g.aliases ?? [])]),
  );
  for (const alias of Object.keys(own.aliases)) have.add(alias.toLowerCase());

  const catalogVersion =
    opts.version ?? readLock(dir)?.['tm-grammars'] ?? TM_GRAMMARS_VERSION;
  const catalog = await loadCatalog(catalogVersion, opts.fetch);
  const builtIn = await builtInNames(catalog, target);
  const { fenceLanguages } = await import('@emiljs/ext-shiki');
  const missing = fenceLanguages(source).filter(
    (l) => !PLAIN_LANGS.has(l) && !builtIn.has(l) && !have.has(l),
  );
  if (missing.length === 0) {
    return {
      written: [],
      lines: [`Every fence language already has a grammar (${target}).`],
    };
  }
  return run(
    missing,
    { ...opts, dir, version: catalogVersion, relativeTo: deckDir },
    () => (target === 'quarto' ? builtIn : new Set<string>()),
  );
}

/** `emiljs grammar list [query]`: the grammar names (and aliases) that match. */
export async function listGrammars(
  query: string | undefined,
  opts: Pick<GrammarOptions, 'fetch' | 'version'> & { dir?: string } = {},
): Promise<string[]> {
  const version =
    opts.version ??
    (opts.dir ? readLock(resolve(opts.dir))?.['tm-grammars'] : undefined) ??
    TM_GRAMMARS_VERSION;
  const catalog = await loadCatalog(version, opts.fetch);
  const q = query?.toLowerCase();
  return catalog
    .filter(
      (e) =>
        !q ||
        e.name.includes(q) ||
        e.displayName?.toLowerCase().includes(q) ||
        e.aliases?.some((a) => a.toLowerCase().includes(q)),
    )
    .map((e) => {
      const aliases = e.aliases?.length ? ` (${e.aliases.join(', ')})` : '';
      return `${e.name}${aliases}`;
    });
}
