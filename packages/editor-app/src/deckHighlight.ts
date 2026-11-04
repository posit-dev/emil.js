/**
 * Syntax highlighting for the canvas (on by default, `enabled: false` on the deck's `shiki` extension entry opts out; issues #407, #418). The highlight
 * hook is core's module-level singleton (`setMarkdownHooks`, SPEC A20), so the
 * editor registers it here and re-renders the slides when it changes. It uses
 * the embedded highlighter (synchronous, a fixed set of languages and themes),
 * loaded on demand so a deck without fenced code never fetches the grammars.
 *
 * One editor window shows one deck, so the singleton is enough; a deck's own
 * `langs` grammar files of the `shiki` entry are not read here (they live in the deck folder).
 */
import { useEffect, useRef, useState } from 'react';
import { setMarkdownHooks } from '@emiljs/core';
import type { DocumentConfig } from '@emiljs/core';
import { shikiSetting } from '@emiljs/ext-shiki/setting';
import { renderMath } from './deckMath.js';

const STYLE_ID = 'emiljs-shiki';

type HighlightKeys = Pick<DocumentConfig, 'extensions' | 'theme'>;

/**
 * The setup a deck asks for, as a stable string (the parsed frontmatter changes
 * identity on every edit), or `null` for no highlighting. Highlighting is on by
 * default (`enabled: false` on the `shiki` entry opts out), but a deck with no
 * fenced code (`hasCode` false) never loads the highlighter. With no `style`
 * a block renders in a light and a dark theme and the slide's `color-scheme`
 * picks, so a dark deck needs no different setup.
 */
export function highlightKey(
  frontmatter: HighlightKeys,
  hasCode = true,
): string | null {
  const { enabled, options } = shikiSetting(frontmatter.extensions);
  if (enabled === false) return null;
  if (enabled !== true && !hasCode) return null;
  return JSON.stringify([
    options.style ?? null,
    options.themes ?? null,
    options.aliases ?? null,
  ]);
}

function setStylesheet(css: string | null): void {
  let el = document.getElementById(STYLE_ID);
  if (css === null) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement('style');
    el.id = STYLE_ID;
    document.head.append(el);
  }
  el.textContent = css;
}

/**
 * Registers the open deck's highlighter and returns a counter that changes each
 * time the registration does, for the caller to fold into the `<Deck>` key: the
 * slides are memoized, so only a remount re-renders them with the new hook.
 * A theme the embedded set lacks is reported by `onError` and the code stays
 * plain.
 */
export function useDeckHighlighter(
  frontmatter: HighlightKeys,
  onError?: (message: string) => void,
  hasCode = true,
): number {
  const key = highlightKey(frontmatter, hasCode);
  const [epoch, setEpoch] = useState(0);
  const active = useRef(false);
  useEffect(() => {
    let cancelled = false;
    const clear = () => {
      if (!active.current) return;
      active.current = false;
      setMarkdownHooks({ renderMath });
      setStylesheet(null);
      setEpoch((n) => n + 1);
    };
    if (key === null) {
      clear();
      return;
    }
    const [theme, themes, aliases] = JSON.parse(key) as [
      string | null,
      { light?: string; dark?: string } | null,
      Record<string, string> | null,
    ];
    void import('@emiljs/ext-shiki/embedded')
      .then(({ createEmbeddedHighlighter }) => {
        if (cancelled) return;
        const shiki = createEmbeddedHighlighter({
          theme: theme ?? undefined,
          themes: themes ?? undefined,
          aliases: aliases ?? undefined,
        });
        setMarkdownHooks({ highlightCode: shiki.highlightCode, renderMath });
        setStylesheet(shiki.css);
        active.current = true;
        setEpoch((n) => n + 1);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        clear();
        onError?.(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [key]);
  return epoch;
}
