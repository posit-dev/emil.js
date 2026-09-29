/**
 * The folder<->document-model round-trip (plan Layer 3), built on Phase 1's
 * fs-free `@emiljs/core` additions (`DECK_FILENAME`, `extractAssetRefs`) plus
 * whichever `StorageAdapter` a caller supplies. This module does no adapter
 * selection or UI of its own: it only knows how to read a deck `.md` file
 * (`DECK_FILENAME` by default, but any filename a caller passes -- issue #226,
 * a folder can hold several sibling decks) out of a folder into a parsed
 * `Deck`, write a `Deck` back, and list the `.md` candidates a folder has.
 *
 * Copying the referenced asset files themselves (images, fonts, video) is not
 * done here yet: this app doesn't add or edit assets, only reads/writes the
 * `.md`, so `assetRefs` is surfaced for display (and for a future save/export
 * step to act on) rather than acted on automatically.
 */
import type { Deck } from '@emiljs/core';
import {
  DECK_FILENAME,
  extractAssetRefs,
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
}

/** Read `filename` (default `DECK_FILENAME`) out of the adapter's folder and parse it. */
export async function loadDeckFolder(
  adapter: StorageAdapter,
  filename: string = DECK_FILENAME,
): Promise<LoadedDeckFolder> {
  const bytes = await adapter.readFile(filename);
  const deck = parse(decoder.decode(bytes));
  return { deck, assetRefs: extractAssetRefs(deck) };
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
export async function listDeckFiles(
  adapter: StorageAdapter,
): Promise<string[]> {
  const files = (await adapter.listTopLevelFiles()).filter((path) =>
    path.endsWith('.md'),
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
