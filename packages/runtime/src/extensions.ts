/**
 * The runtime half of an extension (extension system, P3): a function the page
 * calls once per deck, after the deck is enhanced, with the deck and the
 * extension's own options. It uses the same `deck.steps.define`, events and
 * `ctx` any page script does; nothing else is new. It may return a cleanup
 * function, which runs when the deck is destroyed.
 *
 * The build half has already emitted complete static HTML (the enhancement-only
 * rule), so a runtime half only adds behavior to markup that is readable
 * without it.
 */
import type { EmilDeck } from './types.js';

export interface RuntimeExtension {
  /** The extension's name, for error messages. */
  name: string;
  /** The deck's validated `options` for this extension (JSON). */
  options?: Record<string, unknown>;
  run(
    deck: EmilDeck,
    options: Record<string, unknown>,
  ): void | (() => void) | undefined;
}

/**
 * Runs each extension's runtime half on `deck`. One that throws is reported
 * with its name and skipped, so it cannot stop the others or the deck.
 */
export function runExtensions(
  deck: EmilDeck,
  extensions: readonly RuntimeExtension[] | undefined,
): void {
  for (const extension of extensions ?? []) {
    try {
      // A copy per deck, so decks sharing a page never share mutable options.
      const cleanup = extension.run(
        deck,
        structuredClone(extension.options ?? {}),
      );
      if (typeof cleanup === 'function') {
        deck.on('destroy', () => {
          try {
            cleanup();
          } catch (err) {
            console.error(
              `emiljs: extension "${extension.name}" cleanup failed`,
              err,
            );
          }
        });
      }
    } catch (err) {
      console.error(`emiljs: extension "${extension.name}" failed`, err);
    }
  }
}
