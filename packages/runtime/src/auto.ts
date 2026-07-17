/**
 * Auto-enhance entry. Injected as a `<script>` by the CLI/Quarto so a deck
 * upgrades to deck mode when JS is available and falls back to the static scroll
 * baseline when it is not. Enhances every `.emiljs` container on the page.
 *
 * Per-deck options may be supplied as JSON in a sibling
 * `<script type="application/json" class="emiljs-config">`.
 */
import { enhance } from './deck.js';
import type { RuntimeOptions } from './types.js';

declare global {
  interface Window {
    __EMILJS_OPTIONS__?: RuntimeOptions;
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
  for (const root of document.querySelectorAll<HTMLElement>('.emiljs')) {
    enhance(root, readOptions(root));
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', enhanceAll, { once: true });
} else {
  enhanceAll();
}
