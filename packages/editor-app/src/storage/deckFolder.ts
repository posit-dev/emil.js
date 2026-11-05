/**
 * The folder<->document-model round-trip (plan Layer 3), built on Phase 1's
 * fs-free `@emiljs/core` additions (`DECK_FILENAME`, `extractAssetRefs`) plus
 * whichever `StorageAdapter` a caller supplies. This module does no adapter
 * selection or UI of its own: it only knows how to read a deck `.md` file
 * (`DECK_FILENAME` by default, but any filename a caller passes -- issue #226,
 * a folder can hold several sibling decks) out of a folder into a parsed
 * `Deck`, write a `Deck` back, and list the `.md` candidates a folder has.
 *
 * Copying the referenced asset files themselves (images, fonts, video) is
 * `copyDeckAssets`'s job below, driven by the same `assetRefs` this module
 * already surfaces (which include the font files a deck declares in `fonts:`,
 * issue #227) -- used so far only by the dev-seed effect in `App.tsx`
 * (issue #255), which re-seeds a scratch folder from a deck whose assets live
 * in a different source folder.
 */
import type { Deck } from '@emiljs/core';
import {
  DECK_FILENAME,
  extractAssetRefs,
  isLocalTemplateFile,
  parse,
  serialize,
} from '@emiljs/core';
import type { StorageAdapter } from './adapter.js';

const decoder = new TextDecoder();
const encoder = new TextEncoder();

export interface LoadedDeckFolder {
  deck: Deck;
  /** Relative asset paths the deck references (`@emiljs/core.extractAssetRefs`). */
  assetRefs: string[];
  /** The file's text exactly as read, before parsing (the conflict check compares against it). */
  text: string;
}

/** Read `filename` (default `DECK_FILENAME`) out of the adapter's folder and parse it. */
export async function loadDeckFolder(
  adapter: StorageAdapter,
  filename: string = DECK_FILENAME,
): Promise<LoadedDeckFolder> {
  const bytes = await adapter.readFile(filename);
  const text = decoder.decode(bytes);
  const deck = parse(text);
  return { deck, assetRefs: extractAssetRefs(deck), text };
}

/** The Markdown a New deck starts from: one title slide. */
export const NEW_DECK_SOURCE = '# Untitled deck\n';

/** Whether the folder exists and holds `filename` at its top level (a folder that cannot be listed counts as no). */
export async function deckExists(
  adapter: StorageAdapter,
  filename: string,
): Promise<boolean> {
  try {
    return (await adapter.listTopLevelFiles()).includes(filename);
  } catch {
    return false;
  }
}

/** The file's current text, or `null` when it does not exist (or cannot be read). */
export async function readDeckText(
  adapter: StorageAdapter,
  filename: string,
): Promise<string | null> {
  try {
    return decoder.decode(await adapter.readFile(filename));
  } catch {
    return null;
  }
}

/**
 * A deck file name for saving a copy next to `filename`: `deck.md` becomes
 * `deck-copy.md`, then `deck-copy-2.md`, and so on, skipping names in `taken`.
 */
export function copyDeckFileName(filename: string, taken: string[]): string {
  const stem = filename.replace(/\.md$/, '');
  const used = new Set(taken);
  let candidate = `${stem}-copy.md`;
  for (let n = 2; used.has(candidate); n += 1) {
    candidate = `${stem}-copy-${n}.md`;
  }
  return candidate;
}

/** Serialize a `Deck` and write it back to `filename` (default `DECK_FILENAME`) in the adapter's folder. */
export async function saveDeckFolder(
  adapter: StorageAdapter,
  deck: Deck,
  filename: string = DECK_FILENAME,
): Promise<void> {
  await adapter.writeFile(filename, encoder.encode(serialize(deck)));
}

/**
 * Every `.md` file directly in the adapter's folder root (via
 * `listTopLevelFiles`, not the recursive `listFiles` -- a picked folder can
 * contain a `node_modules`, `dist`, or similar large/unrelated subdirectory
 * that a full recursive walk would needlessly descend into), sorted with
 * `DECK_FILENAME` first -- it's the conventional default -- then the rest
 * alphabetically. Lets a caller (issue #226) offer a picker when a folder has
 * more than one candidate deck instead of always reading the hardcoded
 * `DECK_FILENAME`.
 */
/**
 * Copy a whole project folder into `destination` for Save As: every file
 * (assets, style sheets, fonts, the `.emiljs/` editor config) except other
 * decks (`.md` files in the folder root) and stray temp files from an
 * interrupted atomic write. The caller then writes the open deck itself.
 */
export async function copyProjectFiles(
  source: StorageAdapter,
  destination: StorageAdapter,
): Promise<void> {
  for (const path of await source.listFiles()) {
    if (!path.includes('/') && path.endsWith('.md')) continue;
    if (path.endsWith('.emiljs-tmp')) continue;
    await destination.writeFile(path, await source.readFile(path));
  }
}

/**
 * Copy every relative asset `deck` references (`@emiljs/core.extractAssetRefs`)
 * from `source` into `destination`, preserving its relative path. Used to
 * carry a deck's sibling assets along when it's seeded into a folder other
 * than the one it was originally read from (issue #255's dev-seed scratch
 * folder, re-seeded from `examples/showcase-deck` on every `tauri dev`
 * launch). A ref missing from `source` (a broken/orphaned reference, issue
 * #176's concern, not this function's) is skipped rather than failing the
 * whole copy over one bad path.
 */
export async function copyDeckAssets(
  source: StorageAdapter,
  destination: StorageAdapter,
  deck: Deck,
): Promise<void> {
  for (const ref of extractAssetRefs(deck)) {
    try {
      const data = await source.readFile(ref);
      await destination.writeFile(ref, data);
    } catch {
      // Missing/unreadable source asset: leave it out rather than abort the
      // rest of the copy.
    }
  }
}

export async function listDeckFiles(
  adapter: StorageAdapter,
): Promise<string[]> {
  // A deck's own `<deck>.template.md` (issue #345) is its layouts, not a deck.
  const files = (await adapter.listTopLevelFiles()).filter(
    (path) => path.endsWith('.md') && !isLocalTemplateFile(path),
  );
  return files.sort((a, b) => {
    if (a === DECK_FILENAME) return -1;
    if (b === DECK_FILENAME) return 1;
    return a.localeCompare(b);
  });
}

/**
 * Like `loadDeckFolder`, but tolerant of a folder with no `DECK_FILENAME`
 * yet: returns `null` instead of throwing. A freshly picked empty folder (or
 * any folder a caller wants to adopt purely as a save/asset target for a
 * deck that's already open, e.g. so images dropped/pasted onto the canvas
 * have somewhere to be copied to) is not an error case -- only a caller
 * trying to *load* an existing deck from it would need to fall back to
 * keeping whatever deck it already has, rather than losing the folder pick
 * entirely to an unhandled rejection.
 */
export async function openDeckFolder(
  adapter: StorageAdapter,
  filename: string = DECK_FILENAME,
): Promise<LoadedDeckFolder | null> {
  try {
    return await loadDeckFolder(adapter, filename);
  } catch {
    return null;
  }
}

export interface AssetAudit {
  /** A deck asset ref (`@emiljs/core.extractAssetRefs`) with no matching file in the folder. */
  missing: string[];
  /** A file in the folder that no slide/frontmatter references, sorted. */
  orphaned: string[];
}

/**
 * Diff `deck`'s asset references against `files` (every path in the folder,
 * e.g. from `StorageAdapter.listFiles()`) for issue #176: `missing` is a
 * referenced path absent from `files` (a broken reference), `orphaned` is a
 * file present but never referenced (dead weight worth cleaning up before
 * shipping/exporting). The deck's own `.md` file(s) and the `.emiljs/`
 * editor-config sidecar (`editorConfig.ts`) are folder content, not slide
 * assets -- `extractAssetRefs` never returns them, so they're excluded from
 * `orphaned` rather than flagged as unreferenced.
 */
export function findAssetIssues(deck: Deck, files: string[]): AssetAudit {
  const refs = extractAssetRefs(deck);
  const fileSet = new Set(files);
  const refSet = new Set(refs);
  const missing = refs.filter((ref) => !fileSet.has(ref));
  const orphaned = files
    .filter(
      (file) =>
        !refSet.has(file) &&
        !file.endsWith('.md') &&
        !file.startsWith('.emiljs/'),
    )
    .sort();
  return { missing, orphaned };
}
