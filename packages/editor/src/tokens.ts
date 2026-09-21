/**
 * Token-list parsing shared by the class/variant fields (editor.md §M7.a).
 * Mirrors `@emiljs/core.parse`'s own comma/space splitting so what the editor
 * writes back normalizes identically to what a fresh parse would produce.
 */

/** Parse a comma/space-separated field into a token list, or `undefined` when empty (removes the key). */
export function parseTokenField(value: string): string[] | undefined {
  const tokens = value
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  return tokens.length > 0 ? tokens : undefined;
}

/** Render a token list back to the comma-separated field text. */
export function formatTokenField(tokens: string[] | undefined): string {
  return tokens ? tokens.join(', ') : '';
}
