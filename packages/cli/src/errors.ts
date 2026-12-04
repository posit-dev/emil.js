/**
 * A small typed error hierarchy for the CLI (issue #39). Every failure the CLI
 * raises on its own carries a stable machine `code` (rather than only a
 * free-text message) so a caller driving the CLI can branch on *what* failed,
 * and an optional source `location`/`input` for the parse-and-resolve failures
 * an editor integration most wants to point at.
 *
 * These back the opt-in `--json` error output: `toErrorPayload` renders any
 * error (typed or not) into the single JSON object printed to stderr. Human
 * output is untouched — without `--json` a failure still throws and surfaces
 * exactly as before.
 */

import { FrontmatterYamlError } from '@emiljs/core';

/** A 1-based source position inside the deck `input`. */
export interface ErrorLocation {
  line: number;
  column?: number;
}

export interface EmiljsErrorOptions {
  /** The deck source path the failure relates to. */
  input?: string;
  /** Where in `input` the failure is, when known (parse/frontmatter/theme). */
  location?: ErrorLocation;
  /** Underlying cause, preserved for stack/debugging. */
  cause?: unknown;
}

/** Base class for every failure the CLI raises with a stable machine `code`. */
export class EmiljsError extends Error {
  readonly code: string;
  readonly input?: string;
  readonly location?: ErrorLocation;

  constructor(code: string, message: string, options: EmiljsErrorOptions = {}) {
    super(
      message,
      options.cause != null ? { cause: options.cause } : undefined,
    );
    this.name = 'EmiljsError';
    this.code = code;
    this.input = options.input;
    this.location = options.location;
  }
}

/** A `theme:` source (bundled name, path, or package) could not be resolved. */
export class ThemeNotFoundError extends EmiljsError {
  constructor(message: string, options: EmiljsErrorOptions = {}) {
    super('THEME_NOT_FOUND', message, options);
    this.name = 'ThemeNotFoundError';
  }
}

/** A `--range` spec had a token that isn't a number or `a-b` range. */
export class InvalidRangeError extends EmiljsError {
  constructor(message: string, options: EmiljsErrorOptions = {}) {
    super('INVALID_RANGE', message, options);
    this.name = 'InvalidRangeError';
  }
}

/** `--og-image` was passed a spec that isn't `auto`/`slide-N`/a number. */
export class InvalidOgImageError extends EmiljsError {
  constructor(message: string, options: EmiljsErrorOptions = {}) {
    super('INVALID_OG_IMAGE', message, options);
    this.name = 'InvalidOgImageError';
  }
}

/** `export` was invoked without a `--format` or `--og-image` to produce. */
export class MissingFormatError extends EmiljsError {
  constructor(message: string, options: EmiljsErrorOptions = {}) {
    super('MISSING_FORMAT', message, options);
    this.name = 'MissingFormatError';
  }
}

/** `--steps` (one page per step) was asked of a format that cannot make them. */
export class StepsFormatError extends EmiljsError {
  constructor(message: string, options: EmiljsErrorOptions = {}) {
    super('STEPS_NEEDS_PDF', message, options);
    this.name = 'StepsFormatError';
  }
}

/**
 * An extension the deck lists (`extensions:`) could not be loaded: not found, a
 * bad `apiVersion`, a module that throws, or an entry in the wrong shape. The
 * build fails rather than skipping it, so a stale deck is never silently wrong.
 */
export class ExtensionLoadError extends EmiljsError {
  constructor(message: string, options: EmiljsErrorOptions = {}) {
    super('EXTENSION_LOAD_FAILED', message, options);
    this.name = 'ExtensionLoadError';
  }
}

/**
 * `emiljs add` could not install an extension: a spec that is not `org/name@ref`,
 * a download that failed, an archive that is not an extension folder, or a folder
 * that is already installed. Nothing is written when it fails.
 */
export class ExtensionInstallError extends EmiljsError {
  constructor(message: string, options: EmiljsErrorOptions = {}) {
    super('EXTENSION_INSTALL_FAILED', message, options);
    this.name = 'ExtensionInstallError';
  }
}

/**
 * Every machine `code` a failure can carry under `--json`, with what it means.
 * The docs site's CLI reference page is generated from this, and a test checks
 * that each error class above has an entry, so the page cannot drift.
 */
export const ERROR_CODES = {
  FRONTMATTER_YAML_INVALID:
    'The frontmatter is not valid YAML. Carries `location`.',
  DOCUMENT_FRONTMATTER_INVALID:
    'A document frontmatter key is unknown or has the wrong type of value.',
  SLIDE_FRONTMATTER_INVALID:
    'A slide frontmatter key is unknown or has the wrong type of value.',
  THEME_NOT_FOUND: 'A `theme:` value could not be resolved.',
  MISSING_FORMAT: '`export` needs `--format` or `--og-image`.',
  INVALID_RANGE: 'The `--range` spec could not be read.',
  INVALID_OG_IMAGE: 'The `--og-image` spec could not be read.',
  STEPS_NEEDS_PDF: '`--steps` was used with a format other than PDF.',
  EXTENSION_LOAD_FAILED:
    'A listed extension is missing, invalid or threw while loading.',
  EXTENSION_INSTALL_FAILED: '`add` could not install the extension.',
  INTERNAL_ERROR: 'Anything else: an unexpected failure, which is a bug.',
} as const;

/** The shape of the JSON object printed to stderr on failure under `--json`. */
export interface ErrorPayload {
  ok: false;
  command: string;
  error: {
    code: string;
    message: string;
    input?: string;
    location?: ErrorLocation;
  };
}

/**
 * Map any thrown value to a machine `code`. CLI-native failures carry their own
 * code; `@emiljs/core` still throws plain `Error`s, so its two frontmatter
 * validators are recognised by message and given stable codes here (an editor
 * integration wants to branch on these). Everything else is `INTERNAL_ERROR`.
 */
function codeFor(err: unknown): string {
  if (err instanceof EmiljsError) return err.code;
  if (err instanceof Error) {
    if (err instanceof FrontmatterYamlError) return 'FRONTMATTER_YAML_INVALID';
    if (err.message.startsWith('Invalid document frontmatter')) {
      return 'DOCUMENT_FRONTMATTER_INVALID';
    }
    if (err.message.startsWith('Invalid frontmatter on slide')) {
      return 'SLIDE_FRONTMATTER_INVALID';
    }
  }
  return 'INTERNAL_ERROR';
}

/** A deck-authoring mistake in frontmatter (bad YAML, unknown key, wrong value). */
export function isFrontmatterError(err: unknown): err is Error {
  return (
    err instanceof Error &&
    [
      'FRONTMATTER_YAML_INVALID',
      'DOCUMENT_FRONTMATTER_INVALID',
      'SLIDE_FRONTMATTER_INVALID',
    ].includes(codeFor(err))
  );
}

/** Render any error into the `--json` failure payload for `command`. */
export function toErrorPayload(command: string, err: unknown): ErrorPayload {
  const message = err instanceof Error ? err.message : String(err);
  const error: ErrorPayload['error'] = { code: codeFor(err), message };
  if (err instanceof EmiljsError) {
    if (err.input != null) error.input = err.input;
    if (err.location != null) error.location = err.location;
  } else if (err instanceof FrontmatterYamlError) {
    error.location = { line: err.line, column: err.column };
  }
  return { ok: false, command, error };
}
