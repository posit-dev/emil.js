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

function readOptions(root: HTMLElement): RuntimeOptions {
  const el = root.querySelector<HTMLElement>(
    ':scope > script.emiljs-config[type="application/json"]',
  );
  if (!el?.textContent) return {};
  try {
    return JSON.parse(el.textContent) as RuntimeOptions;
  } catch {
    return {};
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
