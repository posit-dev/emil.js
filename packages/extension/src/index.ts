/**
 * `@emiljs/extension`: the types and the identity helper an emil.js extension
 * imports. Dependency-free at runtime (the one type import below is erased), so
 * an extension author never depends on `@emiljs/core`. The loading, ordering and
 * conflict rules live in `@emiljs/core` (`createExtensionRegistry`) and the CLI.
 */
import type MarkdownIt from 'markdown-it';

export { ExtensionFolderError, loadExtensionFolder } from './folder.js';
export type { ExtensionFileReader } from './folder.js';

/** The extension API version this build of emil.js supports. */
export const EXTENSION_API_VERSION = 1;

/**
 * `trusted` is a build of the author's own deck; `untrusted` is the sanitizing
 * path, where every piece of extension output still goes through the sanitizer.
 */
export type ExtensionMode = 'trusted' | 'untrusted';

/** What a build hook receives next to its own arguments. Deliberately small. */
export interface ExtensionContext<Options = Record<string, unknown>> {
  /** This extension's `options` entry from the deck, validated against `optionsSchema`. */
  readonly options: Options;
  readonly mode: ExtensionMode;
  /** The deck's document frontmatter, read-only. */
  readonly frontmatter: Readonly<Record<string, unknown>>;
  /** A non-blocking warning, reported with the extension's name. */
  warn(message: string): void;
}

/**
 * Renders a fenced code block of one language to HTML. A falsy return falls
 * through to `highlightCode`, then to markdown-it's own escaped rendering.
 */
export type FenceHandler<Options = Record<string, unknown>> = (
  code: string,
  ctx: ExtensionContext<Options>,
) => string | undefined | null | false;

/**
 * The build-time half. Isomorphic: no Node built-ins, no filesystem, so the same
 * hooks run in the CLI, the editor's webview, React and Quarto's Deno.
 */
export interface ExtensionBuild<Options = Record<string, unknown>> {
  /** Fenced code blocks by language tag. Runs before `highlightCode`. */
  fences?: Record<string, FenceHandler<Options>>;
  /**
   * Install markdown-it plugins. Tokens a rule produces should carry `map`
   * source positions, so the editor can write edits back through them.
   */
  markdownIt?: (md: MarkdownIt, ctx: ExtensionContext<Options>) => void;
  /** Highlight a fenced code block (`lang` is `''` for none), or return `undefined`. */
  highlightCode?: (
    code: string,
    lang: string,
    ctx: ExtensionContext<Options>,
  ) => string | undefined;
  /** Render `$...$` (`displayMode` false) or `$$...$$` (true), or return `undefined`. */
  renderMath?: (
    tex: string,
    displayMode: boolean,
    ctx: ExtensionContext<Options>,
  ) => string | undefined;
  /** Last-step string transform of a slide's rendered content. No DOM: string in, string out. */
  transformHtml?: (html: string, ctx: ExtensionContext<Options>) => string;
}

export interface ExtensionVocabulary {
  classes?: string[];
  variants?: string[];
  layouts?: string[];
}

export interface ExtensionRuntime {
  /** A self-contained browser ES module, default export `(deck, options) => void | cleanup`. */
  code?: string;
  /** Declares that the build half emits complete static HTML and the runtime only enhances it. */
  enhancement?: boolean;
}

export interface Extension<Options = Record<string, unknown>> {
  /** Unique within a deck. Used in markup namespaces (`data-ext-<name>`) and messages. */
  name: string;
  version?: string;
  /** Bumped only on a breaking change to this API. Required; checked by the host. */
  apiVersion: number;
  /** JSON Schema for this extension's `options`. */
  optionsSchema?: Record<string, unknown>;
  build?: ExtensionBuild<Options>;
  /** CSS for the page, placed in this extension's own cascade layer. */
  css?: string;
  vocabulary?: ExtensionVocabulary;
  /** Layout skeletons, in the `template.md` format. */
  templates?: string;
  runtime?: ExtensionRuntime;
}

/**
 * One entry of the `extensions:` frontmatter list: a string (a bare name or a
 * path), or an object with `name` or `src` plus `options`. `enabled: false`
 * turns off a first-party default.
 */
export type ExtensionEntry =
  | string
  | {
      name?: string;
      src?: string;
      options?: Record<string, unknown>;
      enabled?: boolean;
    };

/** Identity at runtime; exists so an extension module is type-checked where it is written. */
export function defineExtension<Options = Record<string, unknown>>(
  extension: Extension<Options>,
): Extension<Options> {
  return extension;
}
