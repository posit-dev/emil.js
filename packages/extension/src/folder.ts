/**
 * The folder form of an extension: `index.js` plus optional sibling `style.css`,
 * `runtime.js` and `template.md`, read into one extension object. The reading is
 * a function over an injected `ExtensionFileReader`, so the CLI (Node), Quarto's
 * Deno and the editor's webview each supply their own file access and cannot
 * drift in what a folder means.
 */
import type { Extension } from './index.js';

/** The file access a host provides. Paths are `<dir>/<file>` with `/` separators. */
export interface ExtensionFileReader {
  /** The file's text, or `undefined` when it does not exist. */
  readText(path: string): Promise<string | undefined> | string | undefined;
  /** Import the module at `path` and return its namespace. */
  importModule(path: string): Promise<unknown>;
}

/** Thrown for a folder that cannot be turned into an extension; the message names it. */
export class ExtensionFolderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExtensionFolderError';
  }
}

const join = (dir: string, file: string): string =>
  `${dir.replace(/[\\/]+$/, '')}/${file}`;

/**
 * Loads the extension in `dir`. `index.js` must exist and default-export an
 * extension object. Each sibling file fills its field (`style.css` to `css`,
 * `runtime.js` to `runtime.code`, `template.md` to `templates`); a field set both
 * by the sibling file and by `index.js` is an error, so there is never a silent
 * winner.
 */
export async function loadExtensionFolder(
  dir: string,
  reader: ExtensionFileReader,
): Promise<Extension> {
  const label = dir;
  const indexPath = join(dir, 'index.js');
  if ((await reader.readText(indexPath)) === undefined) {
    throw new ExtensionFolderError(
      `${label}: an extension folder needs an index.js (not found at ${indexPath})`,
    );
  }
  const mod = (await reader.importModule(indexPath)) as {
    default?: unknown;
  } | null;
  const exported =
    mod && typeof mod === 'object' && 'default' in mod ? mod.default : mod;
  if (
    !exported ||
    typeof exported !== 'object' ||
    Array.isArray(exported) ||
    typeof (exported as Extension).name !== 'string'
  ) {
    throw new ExtensionFolderError(
      `${label}: index.js must default-export an extension object (defineExtension({ name, apiVersion, ... }))`,
    );
  }
  const extension: Extension = { ...(exported as Extension) };

  const css = await reader.readText(join(dir, 'style.css'));
  const runtime = await reader.readText(join(dir, 'runtime.js'));
  const templates = await reader.readText(join(dir, 'template.md'));

  const both = (file: string, field: string): never => {
    throw new ExtensionFolderError(
      `${label}: extension "${extension.name}" sets \`${field}\` in index.js and also has ${file}; use one`,
    );
  };
  if (css !== undefined) {
    if (extension.css !== undefined) both('style.css', 'css');
    extension.css = css;
  }
  if (runtime !== undefined) {
    if (extension.runtime?.code !== undefined)
      both('runtime.js', 'runtime.code');
    extension.runtime = { ...extension.runtime, code: runtime };
  }
  if (templates !== undefined) {
    if (extension.templates !== undefined) both('template.md', 'templates');
    extension.templates = templates;
  }
  return extension;
}
