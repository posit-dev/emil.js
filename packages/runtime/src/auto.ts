/**
 * Auto-enhance entry. Injected as a `<script>` by the CLI/Quarto so a deck
 * upgrades to deck mode when JS is available and falls back to the static scroll
 * baseline when it is not. Enhances every `.emiljs` container on the page.
 *
 * Per-deck options may be supplied as JSON in a sibling
 * `<script type="application/json" class="emiljs-config">`.
 */
import { enhance } from './deck.js';
import type { RuntimeExtension } from './extensions.js';
import type { RuntimeOptions } from './types.js';

declare global {
  interface Window {
    __EMILJS_OPTIONS__?: RuntimeOptions;
    /**
     * The runtime halves of the page's extensions, pushed by the scripts the
     * build writes before this entry. Each runs once on every deck enhanced
     * here, with its own copy of the options.
     */
    __EMILJS_EXTENSIONS__?: RuntimeExtension[];
  }
}

function readOptions(root: HTMLElement): RuntimeOptions {
  // Page-level defaults (emitted by the CLI from document frontmatter) merged
  // under any per-deck config script.
  const global = window.__EMILJS_OPTIONS__ ?? {};
  const el = root.querySelector<HTMLElement>(
    ':scope > script.emiljs-config[type="application/json"]',
  );
  if (!el?.textContent) return { ...global };
  try {
    return { ...global, ...(JSON.parse(el.textContent) as RuntimeOptions) };
  } catch {
    return { ...global };
  }
}

function enhanceAll(): void {
  const roots = document.querySelectorAll<HTMLElement>('.emiljs');
  for (const root of roots) {
    // One URL hash cannot track several decks, so only a lone deck keeps the
    // slide position in it (what lets a live-reload preview land back on the
    // slide being edited); a page-level `hash` option still overrides.
    enhance(root, {
      hash: roots.length === 1,
      ...readOptions(root),
      extensions: window.__EMILJS_EXTENSIONS__ ?? [],
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', enhanceAll, { once: true });
} else {
  enhanceAll();
}
