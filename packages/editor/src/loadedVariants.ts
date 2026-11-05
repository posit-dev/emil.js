/**
 * The variants the CSS loaded on the page styles (issue #552). The editor
 * cannot read a theme's file (a `theme:` path or npm package is the CLI's to
 * resolve), but it always knows which CSS is actually in the page: the bundled
 * theme `<Deck>` injects, and any stylesheet its host loads. So the Variant
 * dropdown offers what that CSS styles, with the same scan the schema and the
 * AI skills use (`themeVocabulary`).
 */
import { useEffect, useState } from 'react';
import { themeVocabulary } from '@emiljs/themes';

/**
 * The text of every stylesheet in the document that script may read. A
 * stylesheet from another origin refuses to show its rules, so it falls back to
 * its `<style>` text when it has one and is otherwise skipped.
 */
export function loadedCss(doc: Document = document): string {
  const parts: string[] = [];
  for (const sheet of Array.from(doc.styleSheets)) {
    try {
      parts.push(Array.from(sheet.cssRules, (rule) => rule.cssText).join('\n'));
    } catch {
      const owner = sheet.ownerNode;
      if (owner && 'textContent' in owner && owner.textContent) {
        parts.push(owner.textContent);
      }
    }
  }
  return parts.join('\n');
}

/** The variant names for the document: the bundled starter set, then what its CSS adds. */
export function loadedVariants(doc: Document = document): string[] {
  return themeVocabulary(loadedCss(doc)).variants;
}

const same = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((name, i) => name === b[i]);

/**
 * `loadedVariants()` as state: read once, and read again when a stylesheet is
 * added, removed or rewritten (a theme change, an extension's CSS), so the list
 * follows the deck. The state only changes when the names do.
 */
export function useLoadedVariants(): readonly string[] {
  const [variants, setVariants] = useState<readonly string[]>(() =>
    loadedVariants(),
  );

  useEffect(() => {
    let scheduled = false;
    const refresh = () => {
      scheduled = false;
      const next = loadedVariants();
      setVariants((prev) => (same(prev, next) ? prev : next));
    };
    const schedule = () => {
      if (scheduled) return;
      scheduled = true;
      queueMicrotask(refresh);
    };
    refresh();
    const observer = new MutationObserver(schedule);
    observer.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => observer.disconnect();
  }, []);

  return variants;
}
