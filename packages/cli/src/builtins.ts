/**
 * The built-in default extensions (Shiki and KaTeX) every build path registers
 * at the head of the extension list, so a listed extension that claims
 * `highlightCode` or `renderMath` overrides them without a conflict warning. No
 * dynamic imports in here: the embedded single-file build imports this module
 * too, and a dynamic import would split that bundle (see `highlight-setup.ts`).
 */
import type { ExtensionInput } from '@emiljs/core';
import { katexExtension } from '@emiljs/ext-katex';
import type { Highlighter } from './highlight-setup.js';
import { mathOnError } from './math.js';
import type { BuildWarning } from './warnings.js';

/** Names a deck cannot take over with a local folder: they are always built in. */
export const BUILT_IN_NAMES = ['katex', 'shiki'] as const;

/**
 * KaTeX (always on) and, when the deck has code to highlight, Shiki. `warn`
 * receives a formula that does not parse, as a `MATH_INVALID` warning.
 */
export function builtinDefaults(options: {
  highlighter?: Highlighter;
  warn?: (warning: BuildWarning) => void;
}): ExtensionInput[] {
  const defaults: ExtensionInput[] = [
    {
      extension: katexExtension({ onError: mathOnError(options.warn) }),
      source: 'built-in',
    },
  ];
  if (options.highlighter) {
    defaults.push({
      extension: options.highlighter.extension,
      source: 'built-in',
    });
  }
  return defaults;
}
