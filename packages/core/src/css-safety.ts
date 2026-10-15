/**
 * Safety checks for author-supplied text that is emitted into an inline
 * `style="..."` attribute (`style:` tokens, `background`, `background-size`).
 * Without them a value such as `red; position: fixed` or a key such as
 * `a: b; c` adds declarations the author never meant to write. Frontmatter is
 * trusted, but decks are also assembled by the editor, the MCP tools and the
 * Quarto shim, so the check applies on every path, not only when sanitizing.
 */

const IDENT = /^[a-zA-Z_-][a-zA-Z0-9_-]*$/;

/** A `style:` key must be a CSS-ident-safe suffix of `--emiljs-<key>`. */
export function isSafeTokenKey(key: string): boolean {
  return IDENT.test(key);
}

/**
 * Why `value` cannot be one CSS declaration value, or `null` when it can. A
 * `;`, `{` or `}` is only fine inside a string or parentheses (so
 * `url(data:image/png;base64,...)` still works); quotes and parentheses must
 * balance.
 */
export function declarationValueProblem(value: string): string | null {
  let quote: string | null = null;
  let depth = 0;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = null;
      else if (ch === '\n') return 'an unterminated string';
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(') depth++;
    else if (ch === ')') {
      if (--depth < 0) return 'an unbalanced ")"';
    } else if (depth === 0 && (ch === ';' || ch === '{' || ch === '}')) {
      return `a "${ch}" outside quotes or parentheses`;
    }
  }
  if (quote) return 'an unterminated string';
  if (depth > 0) return 'an unbalanced "("';
  return null;
}

/** Throws a readable error when a `style:` key or value is unsafe to emit. */
export function assertSafeToken(key: string, value: unknown): void {
  if (!isSafeTokenKey(key)) {
    throw new Error(
      `Invalid style key "${key}": a token name may only contain letters, digits, "-" and "_", and cannot start with a digit`,
    );
  }
  assertSafeValue(`style key "${key}"`, value);
}

/** Throws when `value` (stringified, as it is emitted) is not one declaration value. */
export function assertSafeValue(label: string, value: unknown): void {
  const problem = declarationValueProblem(String(value));
  if (problem) {
    throw new Error(
      `Invalid value for ${label}: contains ${problem} (a value must be a single CSS value)`,
    );
  }
}
