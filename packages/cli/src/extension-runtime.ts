/**
 * The page side of an extension's runtime half (`runtime.code`, extension
 * system P3). The code is a single self-contained module with one
 * `export default (deck, options) => void | cleanup`. It is written to the page
 * as a classic script that registers it on `window.__EMILJS_EXTENSIONS__`, which
 * the runtime's auto entry runs on every deck. A classic script (not a module)
 * so a page opened straight from disk works: browsers refuse module scripts
 * over `file://`. The scripts are added by the page template, never through the
 * Markdown path, so the sanitizer (which strips script tags from the deck's
 * content) is not involved and cannot be used to smuggle one in.
 */
import type { ExtensionRegistry } from '@emiljs/core';
import { ExtensionLoadError } from './errors.js';

type RuntimeEntry = ExtensionRegistry['runtimes'][number];

/** One extension's page script, and where a linked build writes it. */
export interface ExtensionScript {
  name: string;
  /** The classic-script text. */
  text: string;
  /** The linked build's path from the page, `extensions/<name>.js`. */
  file: string;
}

const IMPORT_OR_EXPORT = /^[ \t]*(import|export)\b([ \t]+default\b)?/gm;
const EXPORT_DEFAULT = /^([ \t]*)export[ \t]+default\b/m;

/**
 * Turns an extension's module text into the registering classic script.
 * Throws (naming the extension) when the text is not a single self-contained
 * module with exactly one `export default`.
 */
export function extensionScript(entry: RuntimeEntry): ExtensionScript {
  const fail = (why: string): never => {
    throw new ExtensionLoadError(
      `extension "${entry.name}": runtime.code ${why}`,
    );
  };
  const statements = [...entry.code.matchAll(IMPORT_OR_EXPORT)];
  const defaults = statements.filter((m) => m[1] === 'export' && m[2]);
  if (defaults.length !== 1) {
    fail('must have exactly one `export default (deck, options) => ...`');
  }
  if (statements.length !== defaults.length) {
    fail(
      'must be self-contained: no `import`, and no export other than the default',
    );
  }
  const body = entry.code.replace(EXPORT_DEFAULT, '$1__emiljsDefault =');
  const options = JSON.stringify(entry.options ?? {}).replace(/</g, '\\u003c');
  const text =
    `(window.__EMILJS_EXTENSIONS__ ||= []).push({ name: ${JSON.stringify(entry.name)}, options: ${options}, run: (function () {\n` +
    `'use strict';\nvar __emiljsDefault;\n${body}\n;return __emiljsDefault;\n})() });\n`;
  return { name: entry.name, text, file: `extensions/${entry.name}.js` };
}

/** The page scripts of every extension with a runtime half, in list order. */
export function extensionScripts(
  registry: ExtensionRegistry | undefined,
): ExtensionScript[] {
  return (registry?.runtimes ?? []).map(extensionScript);
}

/** An inline `<script>` for a script's text, guarded against a `</script>` inside it. */
export function inlineScriptTag(text: string): string {
  return `<script>${text.replace(/<\/(script)/gi, '<\\/$1')}</script>`;
}
