/**
 * The folder<->document-model round-trip (plan Layer 3), built on Phase 1's
 * fs-free `@emiljs/core` additions (`DECK_FILENAME`, `extractAssetRefs`) plus
 * whichever `StorageAdapter` a caller supplies. This module does no adapter
 * selection or UI of its own: it only knows how to read a `DECK_FILENAME`
 * out of a folder into a parsed `Deck`, and how to write a `Deck` back.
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

/** Read `DECK_FILENAME` out of the adapter's folder and parse it. */
export async function loadDeckFolder(
  adapter: StorageAdapter,
): Promise<LoadedDeckFolder> {
  const bytes = await adapter.readFile(DECK_FILENAME);
  const deck = parse(decoder.decode(bytes));
  return { deck, assetRefs: extractAssetRefs(deck) };
}

/** Serialize a `Deck` and write it back to `DECK_FILENAME` in the adapter's folder. */
export async function saveDeckFolder(
  adapter: StorageAdapter,
  deck: Deck,
): Promise<void> {
  await adapter.writeFile(DECK_FILENAME, encoder.encode(serialize(deck)));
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
): Promise<LoadedDeckFolder | null> {
  try {
    return await loadDeckFolder(adapter);
  } catch {
    return null;
  }
}
