/**
 * Zip export and import of a deck project (issue #114): the portable form of a
 * deck folder (the deck `.md` files, assets, style sheets, fonts and the
 * `.emiljs/` editor config), for backups, sharing, and later for moving
 * between the desktop app and a browser session.
 *
 * Pure bytes in and out over a `StorageAdapter`; the dialogs and file
 * locations that surround it live with the platform code. Import treats the
 * archive as untrusted: it refuses paths that could escape the target folder
 * (zip-slip), caps the entry count and total size (zip bombs), ignores the
 * clutter macOS's "Compress" adds, and requires a deck at the top level.
 */
import { unzipSync, zipSync } from 'fflate';
import type { Zippable } from 'fflate';
import { DECK_FILENAME } from '@emiljs/core';
import type { StorageAdapter } from './adapter.js';

/** Why a zip could not be imported; the message is meant for the user. */
export class ZipImportError extends Error {}

export interface ZipLimits {
  maxEntries: number;
  /** Total uncompressed bytes. */
  maxBytes: number;
}

export const DEFAULT_ZIP_LIMITS: ZipLimits = {
  maxEntries: 10_000,
  maxBytes: 500 * 1024 * 1024,
};

/** Already compressed formats: stored as they are rather than deflated again. */
const ALREADY_COMPRESSED = /\.(png|jpe?g|gif|webp|woff2?|mp4|webm|zip)$/i;

/**
 * The project as a zip, under a wrapping folder named `rootName` (so that
 * unzipping it by hand makes one tidy folder instead of spilling files). Stray
 * temp files from an interrupted atomic write are left out.
 */
export async function exportProjectZip(
  adapter: Pick<StorageAdapter, 'listFiles' | 'readFile'>,
  rootName: string,
): Promise<Uint8Array> {
  const entries: Zippable = {};
  for (const path of await adapter.listFiles()) {
    if (path.endsWith('.emiljs-tmp')) continue;
    const data = await adapter.readFile(path);
    entries[`${rootName}/${path}`] = ALREADY_COMPRESSED.test(path)
      ? [data, { level: 0 }]
      : data;
  }
  return zipSync(entries, { level: 6 });
}

export interface ParsedProjectZip {
  /** Safe, folder-relative path to contents. */
  files: Map<string, Uint8Array>;
  /** Top-level `.md` files, `DECK_FILENAME` first. */
  decks: string[];
}

/** Normalize one entry name, or throw for one that is not safe to write under a folder. */
function safeSegments(name: string): string[] {
  const slashed = name.replace(/\\/g, '/');
  if (slashed.startsWith('/') || /^[a-zA-Z]:/.test(slashed)) {
    throw new ZipImportError(
      `The zip contains an absolute path (${name}), so it was not imported.`,
    );
  }
  const segments = slashed.split('/').filter((s) => s !== '' && s !== '.');
  if (segments.includes('..')) {
    throw new ZipImportError(
      `The zip contains a path that leaves the folder (${name}), so it was not imported.`,
    );
  }
  return segments;
}

/** Validate and flatten a project zip, without writing anything. */
export function readProjectZip(
  bytes: Uint8Array,
  limits: ZipLimits = DEFAULT_ZIP_LIMITS,
): ParsedProjectZip {
  let entryCount = 0;
  let totalBytes = 0;
  let raw: Record<string, Uint8Array>;
  try {
    raw = unzipSync(bytes, {
      filter: (file) => {
        if (file.name.endsWith('/')) return false;
        entryCount += 1;
        totalBytes += file.originalSize;
        if (entryCount > limits.maxEntries) {
          throw new ZipImportError(
            `The zip has more than ${limits.maxEntries} files, so it was not imported.`,
          );
        }
        if (totalBytes > limits.maxBytes) {
          throw new ZipImportError(
            'The zip is too large when unpacked, so it was not imported.',
          );
        }
        return true;
      },
    });
  } catch (err) {
    if (err instanceof ZipImportError) throw err;
    throw new ZipImportError('That file is not a valid zip archive.');
  }

  let entries: { segments: string[]; data: Uint8Array }[] = [];
  for (const [name, data] of Object.entries(raw)) {
    const segments = safeSegments(name);
    if (segments.length === 0) continue;
    if (segments[0] === '__MACOSX') continue;
    if (segments[segments.length - 1] === '.DS_Store') continue;
    if (segments[segments.length - 1]?.endsWith('.emiljs-tmp')) continue;
    entries.push({ segments, data });
  }

  // One wrapping folder around everything (what "Compress" and our own export
  // produce) is removed, so the deck ends up at the top level.
  const first = entries[0]?.segments[0];
  if (
    entries.length > 0 &&
    entries.every((e) => e.segments.length > 1 && e.segments[0] === first)
  ) {
    entries = entries.map((e) => ({ ...e, segments: e.segments.slice(1) }));
  }

  const files = new Map<string, Uint8Array>();
  for (const { segments, data } of entries) files.set(segments.join('/'), data);

  const decks = [...files.keys()]
    .filter((path) => !path.includes('/') && path.endsWith('.md'))
    .sort((a, b) => {
      if (a === DECK_FILENAME) return -1;
      if (b === DECK_FILENAME) return 1;
      return a.localeCompare(b);
    });
  if (decks.length === 0) {
    throw new ZipImportError(
      `The zip has no deck (a .md file such as ${DECK_FILENAME}) at its top level, so it was not imported.`,
    );
  }
  return { files, decks };
}

/** Write a validated project zip into `target` (which the caller has made sure is a new or empty folder). */
export async function importProjectZip(
  bytes: Uint8Array,
  target: Pick<StorageAdapter, 'writeFile'>,
  limits?: ZipLimits,
): Promise<{ fileCount: number; decks: string[] }> {
  const { files, decks } = readProjectZip(bytes, limits);
  for (const [path, data] of files) await target.writeFile(path, data);
  return { fileCount: files.size, decks };
}
