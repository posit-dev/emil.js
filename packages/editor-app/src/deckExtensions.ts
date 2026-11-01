/**
 * The deck's extensions in the editor (extension system, P3). The editor is a
 * webview with no module loader for a deck folder, so it loads only the
 * first-party extensions that are not built into its hooks already (today
 * `graphviz`), as objects, on demand: a deck that does not list one never
 * fetches its chunk. Another listed extension is reported once and the deck
 * renders without it. Shiki and KaTeX stay on `deckHighlight.ts` and
 * `deckMath.ts`.
 *
 * The registry is handed to `<Deck extensions>` and the slides are memoized, so
 * like the highlighter the caller remounts `<Deck>` when it changes (the
 * returned epoch).
 */
import { useEffect, useRef, useState } from 'react';
import { createExtensionRegistry } from '@emiljs/core';
import type { DocumentConfig, ExtensionRegistry } from '@emiljs/core';
import type { Extension } from '@emiljs/extension';

/** First-party extensions the editor can supply, each loaded on demand. */
const FIRST_PARTY: Record<string, () => Promise<Extension>> = {
  graphviz: async () =>
    (await import('@emiljs/ext-graphviz')).createGraphvizExtension(),
};

/** Built into the editor's own hooks, so listing them needs nothing here. */
const BUILT_IN = new Set(['shiki', 'katex']);

interface Wanted {
  name: string;
  options: Record<string, unknown>;
}

/** The deck's `extensions:` entries by name (a `src` path has no name here). */
function entries(frontmatter: Pick<DocumentConfig, 'extensions'>): {
  wanted: Wanted[];
  unavailable: string[];
} {
  const wanted: Wanted[] = [];
  const unavailable: string[] = [];
  for (const entry of frontmatter.extensions ?? []) {
    const name =
      typeof entry === 'string' ? entry : (entry?.name ?? entry?.src);
    if (!name) continue;
    if (typeof entry === 'object' && entry.enabled === false) continue;
    if (BUILT_IN.has(name)) continue;
    if (!Object.hasOwn(FIRST_PARTY, name)) {
      unavailable.push(name);
    } else {
      wanted.push({
        name,
        options: (typeof entry === 'object' ? entry.options : undefined) ?? {},
      });
    }
  }
  return { wanted, unavailable };
}

/** A stable key for what is wanted (the parsed frontmatter changes identity on every edit). */
export function extensionsKey(
  frontmatter: Pick<DocumentConfig, 'extensions'>,
): string {
  const { wanted, unavailable } = entries(frontmatter);
  return JSON.stringify([wanted, unavailable]);
}

export function useDeckExtensions(
  frontmatter: DocumentConfig,
  onMessage?: (message: string) => void,
): { registry: ExtensionRegistry | undefined; epoch: number } {
  const key = extensionsKey(frontmatter);
  const [state, setState] = useState<{
    registry: ExtensionRegistry | undefined;
    epoch: number;
  }>({ registry: undefined, epoch: 0 });
  const reported = useRef('');
  const frontmatterRef = useRef(frontmatter);
  frontmatterRef.current = frontmatter;
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;

  useEffect(() => {
    let cancelled = false;
    const [wanted, unavailable] = JSON.parse(key) as [Wanted[], string[]];
    if (unavailable.length > 0 && reported.current !== key) {
      reported.current = key;
      onMessageRef.current?.(
        `Extension${unavailable.length > 1 ? 's' : ''} ${unavailable.join(', ')} ${unavailable.length > 1 ? 'are' : 'is'} not available in the editor yet; the deck shows without ${unavailable.length > 1 ? 'them' : 'it'}.`,
      );
    }
    const clear = () =>
      setState((s) =>
        s.registry ? { registry: undefined, epoch: s.epoch + 1 } : s,
      );
    if (wanted.length === 0) {
      clear();
      return;
    }
    void Promise.all(
      wanted.map(async (w) => ({
        extension: await FIRST_PARTY[w.name]!(),
        options: w.options,
        source: 'built-in',
      })),
    )
      .then((inputs) => {
        if (cancelled) return;
        const registry = createExtensionRegistry(inputs, {
          mode: 'trusted',
          frontmatter: frontmatterRef.current as unknown as Record<
            string,
            unknown
          >,
        });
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
