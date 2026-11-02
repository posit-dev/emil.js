/**
 * `emiljs add org/name@ref` (SPEC A47): install an extension from a GitHub
 * repository into `emiljs-extensions/<name>/`, next to the deck, as an explicit
 * author action. Builds never touch the network; only this command does.
 *
 * The repository root is the extension folder (`index.js`, and optionally
 * `style.css`, `runtime.js` and `template.md`), so an extension is published by
 * pushing its folder and tagging it. The archive is read and written as bytes:
 * nothing fetched is ever imported or run here (it first runs when a build lists
 * it, which is the reader's decision, so the output says to read it first).
 *
 * Layout: flat, `emiljs-extensions/<name>/`, with `<name>` the repository's
 * lower-cased name. That is exactly what a bare name in `extensions:` looks up,
 * and names are unique within a deck anyway (the registry rejects a duplicate), so
 * an `<org>` level would add a folder and change nothing. A clash between two
 * organisations' same-named repositories is an error with `--as <name>` to settle it.
 * `extensions.lock.json` beside the folders records where each came from, the
 * commit, and a SHA-256 per file.
 */
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { BUILT_IN_NAMES } from './builtins.js';
import { ExtensionInstallError } from './errors.js';
import { FIRST_PARTY } from './extensions.js';

/** The lock file written beside the installed extensions. */
export const EXTENSIONS_LOCK_FILE = 'extensions.lock.json';

/** Limits on what one archive may unpack to (an extension is a few small files). */
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_FILES = 500;

/** Top-level entries of a repository that are not part of the extension. */
const SKIPPED_TOP = new Set(['.git', '.github', 'node_modules']);

const NAME = /^[a-z][a-z0-9-]*$/;

export interface AddOptions {
  /** Where extensions are installed (absolute, or relative to the working directory). */
  dir: string;
  /** Injected for tests; defaults to the global `fetch`. */
  fetch?: typeof fetch;
  /** Replace an extension that is already installed. */
  force?: boolean;
  /** The folder name to install under, instead of the repository's. */
  as?: string;
}

export interface AddResult {
  /** Files written, the extension's and the lock file. */
  written: string[];
  /** Human-readable lines: what was installed and the frontmatter to add. */
  lines: string[];
  /** The folder name, which is what `extensions:` lists. */
  name: string;
  /** The commit the archive was built from, when GitHub says. */
  commit?: string;
}

export interface Spec {
  org: string;
  repo: string;
  /** A tag, branch or commit; `HEAD` (the default branch) when omitted. */
  ref: string;
}

const fail = (message: string, cause?: unknown): never => {
  throw new ExtensionInstallError(message, cause ? { cause } : {});
};

/** Reads `org/name` or `org/name@ref`. */
export function parseSpec(spec: string): Spec {
  const match = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:@(\S+))?$/.exec(spec);
  if (!match || match[1] === '.' || match[1] === '..') {
    return fail(
      `"${spec}" is not an extension to install: use org/name or org/name@tag (a GitHub repository)`,
    );
  }
  const [, org, repo, ref] = match;
  if (ref !== undefined && (ref.includes('..') || ref.startsWith('/'))) {
    return fail(`"${ref}" is not a valid tag, branch or commit`);
  }
  return { org: org!, repo: repo!, ref: ref ?? 'HEAD' };
}

function sha256(bytes: Uint8Array | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

interface TarEntry {
  path: string;
  /** `0` regular file, `5` directory, anything else is skipped by the caller. */
  type: string;
  body: Buffer;
}

const text = (b: Buffer, start: number, len: number): string => {
  const end = b.indexOf(0, start);
  return b
    .subarray(start, end >= 0 && end < start + len ? end : start + len)
    .toString('utf8');
};

/** `len key=value\n` records of a pax header. */
function paxRecords(body: Buffer): Record<string, string> {
  const records: Record<string, string> = {};
  let at = 0;
  while (at < body.length) {
    const space = body.indexOf(0x20, at);
    if (space < 0) break;
    const len = Number.parseInt(body.subarray(at, space).toString(), 10);
    if (!(len > 0)) break;
    const record = body.subarray(space + 1, at + len - 1).toString('utf8');
    const eq = record.indexOf('=');
    if (eq > 0) records[record.slice(0, eq)] = record.slice(eq + 1);
    at += len;
  }
  return records;
}

/**
 * A minimal reader for the tar archives GitHub produces (ustar, with pax headers
 * for long names and the commit in the global header). It reads bytes and never
 * touches the disk.
 */
export function readTar(tar: Buffer): { entries: TarEntry[]; commit?: string } {
  const entries: TarEntry[] = [];
  let commit: string | undefined;
  let nextPath: string | undefined;
  let at = 0;
  while (at + 512 <= tar.length) {
    const header = tar.subarray(at, at + 512);
    if (header.every((b) => b === 0)) break;
    const size = Number.parseInt(text(header, 124, 12).trim() || '0', 8);
    if (!Number.isFinite(size) || size < 0 || size > MAX_BYTES) {
      return fail('the archive is not a readable tar file');
    }
    const type = String.fromCharCode(header[156] || 0x30);
    const body = tar.subarray(at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;

    if (type === 'g') {
      commit = paxRecords(body).comment ?? commit;
      continue;
    }
    if (type === 'x') {
      nextPath = paxRecords(body).path ?? nextPath;
      continue;
    }
    if (type === 'L') {
      nextPath = body.toString('utf8').replace(/\0+$/, '');
      continue;
    }
    const prefix = text(header, 345, 155);
    const own = text(header, 0, 100);
    const path = nextPath ?? (prefix ? `${prefix}/${own}` : own);
    nextPath = undefined;
    entries.push({ path, type, body });
  }
  return { entries, commit };
}

/**
 * The regular files of an archive, with its single top-level folder stripped
 * (`repo-<sha>/`), as `path -> bytes`. A path that leaves the folder, a link, a
 * device and anything over the limits is dropped or refused, never followed.
 */
export function archiveFiles(entries: TarEntry[]): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  let total = 0;
  for (const entry of entries) {
    if (entry.type !== '0' && entry.type !== '7') continue;
    const parts = entry.path.split('/').filter((p) => p !== '' && p !== '.');
    parts.shift(); // the archive's top-level folder
    if (parts.length === 0 || SKIPPED_TOP.has(parts[0]!)) continue;
    if (parts.some((p) => p === '..' || p.includes('\\') || p.includes(':'))) {
      return fail(
        `the archive has an unsafe path (${entry.path}); nothing was installed`,
      );
    }
    total += entry.body.length;
    if (files.size + 1 > MAX_FILES || total > MAX_BYTES) {
      return fail(
        'the archive is too large for an extension; nothing was installed',
      );
    }
    files.set(parts.join('/'), entry.body);
  }
  return files;
}

interface LockEntry {
  source: string;
  ref: string;
  commit?: string;
  files: Record<string, string>;
}
type Lock = Record<string, LockEntry>;

function readLock(dir: string): Lock {
  try {
    return JSON.parse(
      readFileSync(join(dir, EXTENSIONS_LOCK_FILE), 'utf8'),
    ) as Lock;
  } catch {
    return {};
  }
}

/** `emiljs add org/name@ref`: download, check and write one extension folder. */
export async function addExtension(
  specText: string,
  options: AddOptions,
): Promise<AddResult> {
  const spec = parseSpec(specText);
  const name = options.as ?? spec.repo.toLowerCase().replace(/[._]/g, '-');
  if (!NAME.test(name)) {
    return fail(
      `"${name}" cannot be an extension name (lower case letters, digits and hyphens, starting with a letter); install it under another with --as <name>`,
    );
  }
  if (
    (BUILT_IN_NAMES as readonly string[]).includes(name) ||
    Object.hasOwn(FIRST_PARTY, name)
  ) {
    return fail(
      `"${name}" is a built-in extension name, so a local folder with it would be ignored; install it under another with --as <name>`,
    );
  }

  const root = options.dir;
  const target = join(root, name);
  const lock = readLock(root);
  const source = `github:${spec.org}/${spec.repo}`;
  if (existsSync(target) && !options.force) {
    const have = lock[name];
    return fail(
      have
        ? `"${name}" is already installed from ${have.source}@${have.ref}; add --force to replace it`
        : `${target} already exists; add --force to replace it`,
    );
  }
  if (!options.force && lock[name] && lock[name]!.source !== source) {
    return fail(
      `"${name}" is already installed from ${lock[name]!.source}; install this one under another name with --as <name>`,
    );
  }

  const doFetch = options.fetch ?? fetch;
  const url = `https://codeload.github.com/${spec.org}/${spec.repo}/tar.gz/${spec.ref}`;
  let archive: Buffer;
  try {
    const res = await doFetch(url);
    if (res.status === 404) {
      return fail(
        `${source}@${spec.ref} was not found (a private repository, or no such repository or tag)`,
      );
    }
    if (!res.ok) {
      return fail(
        `could not download ${source}@${spec.ref}: ${res.status} ${res.statusText}`.trim(),
      );
    }
    archive = Buffer.from(await res.arrayBuffer());
  } catch (err) {
    if (err instanceof ExtensionInstallError) throw err;
    return fail(
      `could not download ${source}@${spec.ref}: ${(err as Error).message}`,
      err,
    );
  }

  let files: Map<string, Buffer>;
  let commit: string | undefined;
  try {
    const tar = gunzipSync(archive, { maxOutputLength: MAX_BYTES * 2 });
    const read = readTar(tar);
    commit = read.commit;
    files = archiveFiles(read.entries);
  } catch (err) {
    if (err instanceof ExtensionInstallError) throw err;
    return fail(
      `${source}@${spec.ref} is not a readable archive: ${(err as Error).message}`,
      err,
    );
  }
  if (!files.has('index.js')) {
    return fail(
      `${source}@${spec.ref} is not an extension folder: it has no index.js at its root (an extension is index.js plus optional style.css, runtime.js and template.md)`,
    );
  }

  // Write into a sibling folder first and move it into place, so a failure
  // never leaves half an extension behind.
  const staging = join(root, `.${name}.installing`);
  rmSync(staging, { recursive: true, force: true });
  const written: string[] = [];
  const hashes: Record<string, string> = {};
  for (const [path, bytes] of [...files].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const out = join(staging, path);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, bytes);
    hashes[path] = sha256(bytes);
    written.push(join(target, path));
  }
  rmSync(target, { recursive: true, force: true });
  renameSync(staging, target);

  lock[name] = {
    source,
    ref: spec.ref,
    ...(commit ? { commit } : {}),
    files: hashes,
  };
  const lockPath = join(root, EXTENSIONS_LOCK_FILE);
  const sorted = Object.fromEntries(
    Object.entries(lock).sort(([a], [b]) => (a < b ? -1 : 1)),
  );
  writeFileSync(lockPath, `${JSON.stringify(sorted, null, 2)}\n`);
  written.push(lockPath);

  const short = commit ? `, commit ${commit.slice(0, 7)}` : '';
  return {
    written,
    name,
    commit,
    lines: [
      `Installed ${source}@${spec.ref} -> ${target} (${files.size} file${files.size === 1 ? '' : 's'}${short})`,
      "Add it to the deck's frontmatter:",
      '  extensions:',
      `    - ${name}`,
      `An extension is code that runs in your build: read ${join(target, 'index.js')} before you build with it.`,
    ],
  };
}
